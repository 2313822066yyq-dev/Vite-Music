import { trackModel } from '@/stores/interface'
import { defaultSong } from '@/mock'
import { ElMessage, ElNotification } from 'element-plus'
import type Hls from 'hls.js'
import { PlayMode } from './interface'
import { urlV1 } from '@/api'
interface AudioPlayer {
  isPlaying: Ref<boolean>
  currentTrack: ComputedRef<trackModel>
  currentTime: Ref<number>
  duration: Ref<number>
  volume: Ref<number>
  //   currentLyricIndex: Ref<number>
  audioElement: Ref<HTMLAudioElement | null>
  play: () => Promise<void>
  pause: () => void
  nextTrack: () => void
  prevTrack: () => void
  seek: (time: number) => void
  togglePlayPause: () => void
  setVolume: (volume: number) => void
  setPlayMode: (mode: PlayMode) => void
  loadTrack: () => Promise<void>
}

export const AudioPlayer = () => {
  const audioStore = AudioStore()
  const audioElement = ref<HTMLAudioElement | null>(null)
  const isPlaying = ref(false)
  const volume = ref()
  const playMode = ref<PlayMode>('order') // 默认为顺序播放

  // 当前播放的歌曲
  const currentTrack = computed<trackModel>(
    () => audioStore.trackList[audioStore.currentSongIndex] || defaultSong
  )
  const currentTime = ref(0)
  const duration = ref(0)

  // ===== HLS 播放支持 =====
  type EngineType = 'hlsjs' | 'native-hls' | 'mp3'
  let currentEngine: EngineType = 'mp3'
  let hlsInstance: Hls | null = null
  let hlsTimeout: ReturnType<typeof setTimeout> | null = null
  let hlsModulePromise: Promise<typeof import('hls.js')> | null = null
  // 本次会话中 HLS 播放失败的歌曲，避免反复尝试
  const hlsFailedSongIds = new Set<string>()
  // 用户是否发起过播放（用于 HLS 失败回退后继续播放）
  let playRequested = false

  const loadHlsModule = () => (hlsModulePromise ??= import('hls.js'))

  const destroyHls = () => {
    if (hlsTimeout) {
      clearTimeout(hlsTimeout)
      hlsTimeout = null
    }
    if (hlsInstance) {
      try {
        hlsInstance.destroy()
      } catch (error) {
        console.warn('销毁 hls 实例失败:', error)
      }
      hlsInstance = null
    }
  }

  const nativeHlsSupported = () =>
    !!audioElement.value &&
    audioElement.value.canPlayType('application/vnd.apple.mpegurl') !== ''

  /**
   * HLS 失败时回退到原 MP3，并尽量保留当前播放进度。
   */
  const fallbackToMp3 = (reason?: unknown, forcePlay = false) => {
    const track = currentTrack.value
    const resumeTime = audioElement.value?.currentTime || 0
    const shouldPlay = forcePlay || playRequested || isPlaying.value
    const songId = String(track.id)

    destroyHls()
    currentEngine = 'mp3'
    hlsFailedSongIds.add(songId)
    console.warn('HLS 播放失败，回退 MP3:', reason)

    if (!audioElement.value || !track.url) {
      isPlaying.value = false
      ElMessage.warning('该歌曲暂无播放资源')
      return
    }

    audioElement.value.src = track.url
    audioElement.value.load()
    if (resumeTime > 0) {
      audioElement.value.currentTime = resumeTime
    }
    if (shouldPlay) {
      play()
    }
  }

  /**
   * 用 hls.js 加载 master.m3u8，等清单解析完成后再返回，供上层调用 play()。
   */
  const loadViaHls = async (hlsUrl: string): Promise<void> => {
    const { default: HlsCtor } = await loadHlsModule()
    if (!HlsCtor.isSupported()) {
      throw new Error('当前浏览器不支持 hls.js')
    }
    if (!audioElement.value) {
      throw new Error('audio 元素尚未初始化')
    }

    destroyHls()
    const songId = String(currentTrack.value.id)

    return new Promise<void>((resolve, reject) => {
      let settled = false
      const finish = (ok: boolean, error?: unknown) => {
        if (settled) return
        settled = true
        if (hlsTimeout) {
          clearTimeout(hlsTimeout)
          hlsTimeout = null
        }
        ok ? resolve() : reject(error)
      }

      const instance = new HlsCtor({
        enableWorker: true,
        manifestLoadingTimeOut: 8000,
        manifestLoadingMaxRetry: 1,
        fragLoadingTimeOut: 10000,
      })
      hlsInstance = instance

      instance.on(HlsCtor.Events.MANIFEST_PARSED, () => {
        currentEngine = 'hlsjs'
        finish(true)
      })

      instance.on(HlsCtor.Events.ERROR, (_event, data) => {
        if (!data.fatal) return
        if (!settled) {
          // 还处于加载阶段：交给 loadTrack 的 catch 统一回退
          finish(false, data)
        } else if (hlsInstance === instance) {
          // 播放过程中出现致命错误：直接回退
          fallbackToMp3(data)
        }
      })

      hlsTimeout = setTimeout(() => {
        finish(false, new Error('HLS 清单加载超时'))
      }, 10000)

      instance.loadSource(hlsUrl)
      instance.attachMedia(audioElement.value!)

      // 防止 hls 实例在回调前被替换
      if (hlsInstance !== instance) {
        hlsFailedSongIds.add(songId)
        finish(false, new Error('HLS 实例已被替换'))
      }
    })
  }

  //   // 用于追踪当前歌词索引
  //   const currentLyricIndex = ref(0)

  //   currentTrack.value.lyrics?.lyrics

  //   // 更新当前歌曲歌词索引
  //   const updateCurrentLyricIndex = (newTime: number = 0) => {
  //     if (!currentTrack.value.lyrics?.lines) return

  //     // 找到当前时间对应的歌词行
  //     const lyrics = currentTrack.value.lyrics.lines
  //     const targetIndex = lyrics.findIndex(
  //       (line: { time: number }) => line.time > newTime * 1000
  //     )
  //     currentLyricIndex.value =
  //       targetIndex === -1 ? lyrics.length - 1 : targetIndex - 1
  //   }

  // 播放音乐
  const play = async () => {
    if (!audioElement.value || !audioElement.value.src) return
    playRequested = true
    try {
      // play() 返回 Promise：自动播放策略拦截、资源 404 等都会在这里 reject
      await audioElement.value.play()
      isPlaying.value = true
    } catch (error) {
      isPlaying.value = false
      console.error('播放失败:', error)
    }
  }
  // 跳转到指定时间
  const seek = (time: number) => {
    if (audioElement.value) {
      audioElement.value.currentTime = time
      currentTime.value = time
    }
  }
  // 暂停音乐
  const pause = () => {
    if (audioElement.value) {
      audioElement.value.pause()
      isPlaying.value = false
      playRequested = false
    }
  }

  // 播放下一首
  const nextTrack = async () => {
    switch (playMode.value) {
      case 'loop':
        if (audioStore.currentSongIndex < audioStore.trackList.length - 1) {
          audioStore.currentSongIndex++
        } else {
          audioStore.currentSongIndex = 0 // 从头开始
        }
        break
      case 'shuffle':
        audioStore.currentSongIndex = Math.floor(
          Math.random() * audioStore.trackList.length
        )
        break
      case 'single':
        audioElement.value!.currentTime = 0
        break
      case 'order':
      default:
        if (audioStore.currentSongIndex < audioStore.trackList.length - 1) {
          audioStore.currentSongIndex++
        } else {
          audioStore.currentSongIndex = 0 // 从头开始
        }
        break
    }
    await loadTrack()
    play()
  }

  // 播放上一首
  const prevTrack = async () => {
    switch (playMode.value) {
      case 'loop':
        if (audioStore.currentSongIndex > 0) {
          audioStore.currentSongIndex--
        } else {
          audioStore.currentSongIndex = audioStore.trackList.length - 1 // 从尾开始
        }
        break
      case 'shuffle':
        audioStore.currentSongIndex = Math.floor(
          Math.random() * audioStore.trackList.length
        )
        break
      case 'single':
        audioElement.value!.currentTime = 0
        break
      case 'order':
      default:
        if (audioStore.currentSongIndex > 0) {
          audioStore.currentSongIndex--
        } else {
          audioStore.currentSongIndex = audioStore.trackList.length - 1 // 从尾开始
        }
        break
    }
    await loadTrack()
    play()
  }

  // 加载当前歌曲：优先 HLS，失败或不支持时回退 MP3
  const loadTrack = async () => {
    // 检查歌曲 URL
    await checkUrl()

    if (!audioElement.value) return

    const track = currentTrack.value
    if (!track.url && !track.hlsUrl) {
      isPlaying.value = false
      ElMessage.warning('该歌曲暂无播放资源')
      return
    }

    // 切歌/重载前先销毁旧的 hls 实例
    destroyHls()
    currentEngine = 'mp3'

    const hlsUrl = track.hlsUrl
    const canTryHls = !!hlsUrl && !hlsFailedSongIds.has(String(track.id))

    if (canTryHls) {
      // 优先用 hls.js（Chrome/Edge/Firefox）
      let hlsJsSupported = false
      try {
        const { default: HlsCtor } = await loadHlsModule()
        hlsJsSupported = HlsCtor.isSupported()
      } catch (error) {
        console.warn('hls.js 加载失败:', error)
      }

      if (hlsJsSupported) {
        try {
          await loadViaHls(hlsUrl!)
          return
        } catch (error) {
          console.warn('HLS 加载失败，回退 MP3:', error)
          fallbackToMp3(error)
          return
        }
      }

      // Safari 等原生支持 HLS 的浏览器
      if (nativeHlsSupported()) {
        try {
          currentEngine = 'native-hls'
          audioElement.value.src = hlsUrl!
          audioElement.value.load()
          return
        } catch (error) {
          console.warn('原生 HLS 加载失败，回退 MP3:', error)
        }
      }
    }

    // MP3 兜底
    if (!track.url) {
      isPlaying.value = false
      ElMessage.warning('该歌曲暂无播放资源')
      return
    }
    audioElement.value.src = track.url
    audioElement.value.load()
  }

  // 音频加载/播放出错（404、403、格式不支持等）
  const onError = () => {
    const error = audioElement.value?.error
    console.error('音频加载失败:', error?.code, error?.message)

    // Safari 原生 HLS 失败：回退 MP3
    if (currentEngine === 'native-hls') {
      fallbackToMp3('原生 HLS 播放失败', true)
      return
    }

    // hls.js 的致命错误由 Hls.Events.ERROR 处理，这里不重复提示
    if (currentEngine === 'hlsjs') return

    isPlaying.value = false
    ElMessage.error('音频加载失败，请检查资源是否存在')
  }

  // 检查歌曲 URL
  const checkUrl = async () => {
    // 查看歌曲 URL 是否存在
    if (!currentTrack.value.url) {
      // 如果 currentTrack 的 url 不存在，则获取 URL
      const response = await urlV1(currentTrack.value.id)
      const url = response.data[0]?.url // 获取第一个 URL

      if (!url) return
      // 更新 trackList 中的对应歌曲的 url
      const trackIndex = audioStore.trackList.findIndex(
        (track: { id: any }) => track.id === currentTrack.value.id
      )
      if (trackIndex !== -1) {
        audioStore.trackList[trackIndex].url = url // 更新 URL
      }
    }
    return Promise.resolve()
  }

  // 解析歌词数据
  //   const checkLyrics = () => {
  //     // 查看歌词是否存在
  //     if (!currentTrack.value.lyrics) {
  //       // 如果 currentTrack 的 lyrics 不存在，则获取歌词
  //       lyricNew(currentTrack.value.id).then((response) => {
  //         // 更新 trackList 中的对应歌曲的 url
  //         const trackIndex = audioStore.trackList.findIndex(
  //           (track: { id: any }) => track.id === currentTrack.value.id
  //         )
  //         if (trackIndex !== -1) {
  //           audioStore.trackList[trackIndex].lyrics =
  //             parseAndMergeLyrics(response) // 更新 URL
  //         }
  //       })
  //     }
  //   }

  // 更新当前播放时间
  const updateTime = () => {
    if (audioElement.value) {
      currentTime.value = audioElement.value.currentTime
    }
  }

  // 更新总时长
  const onLoadedMetadata = () => {
    if (audioElement.value) {
      duration.value = audioElement.value.duration
    }
  }

  // 切换播放/暂停状态
  const togglePlayPause = () => {
    if (isPlaying.value) {
      pause()
    } else {
      play()
    }
  }

  // 设置音量
  const setVolume = (newVolume: number) => {
    if (audioElement.value) {
      volume.value = newVolume
      audioStore.setAudioStore('volume', newVolume)
      audioElement.value.volume = newVolume / 100
    }
  }

  // 设置播放模式
  const setPlayMode = (mode: PlayMode) => {
    playMode.value = mode
    const modeText = {
      order: '顺序播放',
      shuffle: '随机播放',
      loop: '列表循环',
      single: '单曲循环',
    }
    ElNotification({
      title: '播放模式',
      message: `已切换为${modeText[mode]}`,
      type: 'success',
    })
  }

  //   // 更新currentLyricIndex
  //   watch(currentTime, (newTime) => {
  //     updateCurrentLyricIndex(newTime)
  //   })

  // 组件挂载时初始化音频元素
  onMounted(() => {
    audioElement.value = new Audio(currentTrack.value.url)
    volume.value = audioStore.volume || 50
    audioElement.value.volume = volume.value / 100
    // 歌词是否存在
    // checkLyrics()
    // 添加事件监听器
    audioElement.value.addEventListener('timeupdate', updateTime)
    audioElement.value.addEventListener('ended', nextTrack)
    audioElement.value.addEventListener('loadedmetadata', onLoadedMetadata)
    audioElement.value.addEventListener('error', onError)
  })

  // 组件卸载时移除事件监听器
  onUnmounted(() => {
    destroyHls()
    if (audioElement.value) {
      audioElement.value.removeEventListener('timeupdate', updateTime)
      audioElement.value.removeEventListener('ended', nextTrack)
      audioElement.value.removeEventListener('loadedmetadata', onLoadedMetadata)
      audioElement.value.removeEventListener('error', onError)
    }
  })

  const audioPlayer: AudioPlayer = {
    isPlaying,
    currentTrack,
    currentTime,
    duration,
    volume,
    // currentLyricIndex,
    audioElement,
    play,
    pause,
    nextTrack,
    prevTrack,
    seek,
    togglePlayPause,
    setVolume,
    setPlayMode,
    loadTrack,
  }

  return audioPlayer
}

export const useAudioPlayer = (): AudioPlayer => {
  const audioPlayer = inject<AudioPlayer>('audioPlayer')
  if (!audioPlayer) {
    throw new Error('useAudioPlayer must be used within a provider')
  }
  return audioPlayer
}
