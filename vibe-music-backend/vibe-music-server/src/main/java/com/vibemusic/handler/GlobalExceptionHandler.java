package com.vibemusic.handler;

import com.vibemusic.constant.MessageConstant;
import lombok.extern.slf4j.Slf4j;
import com.vibemusic.result.Result;
import org.springframework.http.HttpStatus;
import org.springframework.util.StringUtils;
import org.springframework.validation.ObjectError;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestControllerAdvice;

import java.sql.SQLIntegrityConstraintViolationException;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.stream.Collectors;

@Slf4j
@RestControllerAdvice
public class GlobalExceptionHandler {

    private static final Pattern DUPLICATE_ENTRY_PATTERN = Pattern.compile("Duplicate entry '(.+?)' for key '(.+?)'");

    /**
     * 统一返回错误结果
     *
     * @param message 错误信息
     * @return
     */
    private Result errorResult(String message) {
        return Result.error(message);
    }

    /**
     * 处理SQL异常
     *
     * @param ex
     * @return
     */
    @ExceptionHandler(SQLIntegrityConstraintViolationException.class)
    public Result handleSqlIntegrityConstraintViolationException(SQLIntegrityConstraintViolationException ex) {
        log.error("SQL异常：{}", ex.getMessage(), ex);
        Matcher matcher = DUPLICATE_ENTRY_PATTERN.matcher(ex.getMessage());
        try {
            if (matcher.find()) {
                String msg = matcher.group(2) + " " + MessageConstant.ALREADY_EXISTS;
                return errorResult(msg);
            }
        } catch (IndexOutOfBoundsException e) {
            log.error("解析SQL异常时发生错误：{}", e.getMessage(), e);
        }
        return errorResult(MessageConstant.UNKNOWN_ERROR);
    }

    /**
     * 处理 @Valid 参数校验异常。
     * <p>
     * 统一约定：参数校验失败仍返回 HTTP 200 + code=1，前端可直接展示 message；
     * 不再依赖 Controller 里的 BindingResult 手工判断。
     *
     * @param ex 校验异常
     * @return 统一错误结果
     */
    @ExceptionHandler(MethodArgumentNotValidException.class)
    public Result handleMethodArgumentNotValidException(MethodArgumentNotValidException ex) {
        log.warn("参数校验异常：{}", ex.getMessage());
        // 收集所有字段的校验错误信息，保持原有 "输入参数校验失败: xxx; yyy; " 的格式
        String errorMessage = ex.getBindingResult().getAllErrors().stream()
                .map(ObjectError::getDefaultMessage)
                .filter(StringUtils::hasLength)
                .collect(Collectors.joining("; "));
        if (!StringUtils.hasLength(errorMessage)) {
            errorMessage = "参数校验失败";
        }
        return errorResult("输入参数校验失败: " + errorMessage + "; ");
    }

    /**
     * 处理其他未知异常，兜底异常处理
     *
     * @param ex
     * @return
     */
    @ExceptionHandler(Exception.class)
    @ResponseStatus(HttpStatus.INTERNAL_SERVER_ERROR)
    public Result handleException(Exception ex) {
        log.error("未知异常：{}", ex.getMessage(), ex);
        String message = StringUtils.hasLength(ex.getMessage()) ? ex.getMessage() : MessageConstant.UNKNOWN_ERROR;
        return errorResult(message);
    }
}