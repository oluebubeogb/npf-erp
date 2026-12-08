package ng.npf.erp.common;

import org.springframework.boot.autoconfigure.condition.ConditionalOnWebApplication;
import jakarta.servlet.http.HttpServletRequest;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.web.HttpRequestMethodNotSupportedException;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.method.annotation.MethodArgumentTypeMismatchException;
import org.springframework.web.servlet.resource.NoResourceFoundException;

import java.util.LinkedHashMap;
import java.util.Map;

/** Error body: {statusCode, message, error} (message may be a list for validation errors). */
@ConditionalOnWebApplication(type = ConditionalOnWebApplication.Type.SERVLET)
@RestControllerAdvice
public class ErrorHandler {
  private static final Logger log = LoggerFactory.getLogger(ErrorHandler.class);

  public static Map<String, Object> body(HttpStatus s, Object message) {
    Map<String, Object> m = new LinkedHashMap<>();
    m.put("statusCode", s.value());
    m.put("message", message);
    m.put("error", s.getReasonPhrase());
    return m;
  }

  @ExceptionHandler(ApiException.class)
  ResponseEntity<Map<String, Object>> api(ApiException e) { return ResponseEntity.status(e.status).body(body(e.status, e.getMessage())); }

  @ExceptionHandler(MethodArgumentNotValidException.class)
  ResponseEntity<Map<String, Object>> invalid(MethodArgumentNotValidException e) {
    var msgs = e.getBindingResult().getFieldErrors().stream().map(f -> f.getField() + " " + f.getDefaultMessage()).toList();
    return ResponseEntity.badRequest().body(body(HttpStatus.BAD_REQUEST, msgs));
  }

  @ExceptionHandler({HttpMessageNotReadableException.class, MethodArgumentTypeMismatchException.class, IllegalArgumentException.class})
  ResponseEntity<Map<String, Object>> unreadable(Exception e) {
    String m = e instanceof MethodArgumentTypeMismatchException ? "Validation failed (uuid is expected)" : "Invalid request body";
    if (e instanceof HttpMessageNotReadableException h && h.getMessage() != null && h.getMessage().contains("Unrecognized field")) m = "Unknown field in request";
    return ResponseEntity.badRequest().body(body(HttpStatus.BAD_REQUEST, m));
  }

  @ExceptionHandler(NoResourceFoundException.class)
  ResponseEntity<Map<String, Object>> notFound(NoResourceFoundException e) { return ResponseEntity.status(404).body(body(HttpStatus.NOT_FOUND, "Not found")); }

  @ExceptionHandler(HttpRequestMethodNotSupportedException.class)
  ResponseEntity<Map<String, Object>> method(HttpRequestMethodNotSupportedException e) { return ResponseEntity.status(405).body(body(HttpStatus.METHOD_NOT_ALLOWED, "Method not allowed")); }

  @ExceptionHandler(Exception.class)
  ResponseEntity<Map<String, Object>> other(Exception e, HttpServletRequest req) {
    log.error("Unhandled error on {} {}", req.getMethod(), req.getRequestURI(), e);
    return ResponseEntity.status(500).body(body(HttpStatus.INTERNAL_SERVER_ERROR, "Internal server error"));
  }
}
