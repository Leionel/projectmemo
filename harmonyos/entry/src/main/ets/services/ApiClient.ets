import http from '@ohos.net.http';
import { Constants } from '../common/Constants';
import { ApiError } from '../models/Project';
import { isSuccessCode, isNoContent, parseApiError } from '../common/ApiContract';
import { SessionStore } from './SessionStore';

export class ApiClient {
  private baseUrl: string = Constants.requireBaseUrl();

  private buildHeaders(path: string): Record<string, string> {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    // 公开账号接口不附带旧 Token；会话查询、退出、注销与数据导出仍需认证。
    if (!path.startsWith('/api/auth/') || path === '/api/auth/me' || path === '/api/auth/logout' || path === '/api/auth/delete-account' || path === '/api/auth/export-data' || path === '/api/auth/quota') {
      const token = SessionStore.getToken();
      if (token !== '' && token.length > 0) {
        headers['Authorization'] = `Bearer ${token}`;
      }
    }
    return headers;
  }

  private handleResponseError(path: string, responseCode: number, resultStr: string): never {
    if (responseCode === 401) {
      if (!path.startsWith('/api/auth/login')) {
        SessionStore.handleSessionExpired();
        throw new ApiError('UNAUTHORIZED', '登录状态已失效，请重新登录', 401);
      } else {
        throw new ApiError('AUTH_FAILED', '账号或密码错误', 401);
      }
    }
    if (responseCode === 403) {
      const backendError: ApiError = parseApiError(resultStr, responseCode);
      if (backendError.code !== 'HTTP_ERROR') throw backendError;
      throw new ApiError('FORBIDDEN', '无权访问该项目或操作受限', 403);
    }
    if (responseCode === 429) {
      const backendError: ApiError = parseApiError(resultStr, responseCode);
      if (backendError.code !== 'HTTP_ERROR') throw backendError;
      throw new ApiError('RATE_LIMITED', '操作过于频繁，请稍后再试', 429);
    }
    if (responseCode >= 500) {
      const backendError: ApiError = parseApiError(resultStr, responseCode);
      if (backendError.code !== 'HTTP_ERROR') {
        throw backendError;
      }
      throw new ApiError('SERVER_ERROR', '服务端异常，请稍后重试', responseCode);
    }
    throw parseApiError(resultStr, responseCode);
  }

  async get<T>(path: string): Promise<T> {
    const httpRequest = http.createHttp();
    const requestToken: string = SessionStore.getToken();
    try {
      const response: http.HttpResponse = await httpRequest.request(
        `${this.baseUrl}${path}`,
        {
          method: http.RequestMethod.GET,
          header: this.buildHeaders(path),
          expectDataType: http.HttpDataType.STRING,
          connectTimeout: 10000,
          readTimeout: 30000,
        }
      );
      if (requestToken !== SessionStore.getToken()) throw new ApiError('SESSION_CHANGED', '登录状态已变化，请重新进入原任务核对处理结果', 409);
      if (isSuccessCode('GET', response.responseCode)) {
        const result: string = response.result as string;
        return JSON.parse(result) as T;
      } else {
        const errBody: string = response.result as string;
        this.handleResponseError(path, response.responseCode, errBody);
      }
    } catch (e) {
      if (e instanceof ApiError) {
        throw e;
      }
      const errMsg = e instanceof Error ? e.message : (typeof e === 'string' ? e : '');
      if (errMsg.toLowerCase().includes('timeout') || errMsg.includes('timed out')) {
        throw new ApiError('REQUEST_TIMEOUT', '请求处理超时，请刷新查看是否已完成或重试', 408);
      }
      throw new ApiError('NETWORK_ERROR', '网络连接失败，请检查网络设置');
    } finally {
      httpRequest.destroy();
    }
  }

  /** 原始文本 GET（个人数据导出等非 JSON 响应），成功时不做 JSON 解析。 */
  async getText(path: string): Promise<string> {
    const httpRequest = http.createHttp();
    const requestToken: string = SessionStore.getToken();
    try {
      const response: http.HttpResponse = await httpRequest.request(
        `${this.baseUrl}${path}`,
        {
          method: http.RequestMethod.GET,
          header: this.buildHeaders(path),
          expectDataType: http.HttpDataType.STRING,
          connectTimeout: 10000,
          readTimeout: 60000,
        }
      );
      if (requestToken !== SessionStore.getToken()) throw new ApiError('SESSION_CHANGED', '登录状态已变化，请重新进入原任务核对处理结果', 409);
      if (isSuccessCode('GET', response.responseCode)) {
        return response.result as string;
      }
      this.handleResponseError(path, response.responseCode, response.result as string);
    } catch (e) {
      if (e instanceof ApiError) {
        throw e;
      }
      const errMsg = e instanceof Error ? e.message : (typeof e === 'string' ? e : '');
      if (errMsg.toLowerCase().includes('timeout') || errMsg.includes('timed out')) {
        throw new ApiError('REQUEST_TIMEOUT', '请求处理超时，请刷新查看是否已完成或重试', 408);
      }
      throw new ApiError('NETWORK_ERROR', '网络连接失败，请检查网络设置');
    } finally {
      httpRequest.destroy();
    }
  }

  async post<T>(path: string, body: Object | undefined, readTimeoutMs: number = 30000): Promise<T> {    const httpRequest = http.createHttp();
    const requestToken: string = SessionStore.getToken();
    try {
      const options: http.HttpRequestOptions = {
        method: http.RequestMethod.POST,
        header: this.buildHeaders(path),
        expectDataType: http.HttpDataType.STRING,
        connectTimeout: 10000,
        readTimeout: readTimeoutMs,
      };
      if (body !== undefined) {
        options.extraData = JSON.stringify(body);
      }
      const response: http.HttpResponse = await httpRequest.request(
        `${this.baseUrl}${path}`,
        options
      );
      if (requestToken !== SessionStore.getToken()) throw new ApiError('SESSION_CHANGED', '登录状态已变化，请重新进入原任务核对处理结果', 409);
      if (isSuccessCode('POST', response.responseCode)) {
        const result: string = response.result as string;
        return JSON.parse(result) as T;
      } else {
        const errBody: string = response.result as string;
        this.handleResponseError(path, response.responseCode, errBody);
      }
    } catch (e) {
      if (e instanceof ApiError) {
        throw e;
      }
      const errMsg = e instanceof Error ? e.message : (typeof e === 'string' ? e : '');
      if (errMsg.toLowerCase().includes('timeout') || errMsg.includes('timed out')) {
        throw new ApiError('REQUEST_TIMEOUT', '请求处理超时，请刷新查看是否已完成或重试', 408);
      }
      throw new ApiError('NETWORK_ERROR', '网络连接失败，请检查网络设置');
    } finally {
      httpRequest.destroy();
    }
  }

  async patch<T>(path: string, body: Object | undefined): Promise<T> {
    const httpRequest = http.createHttp();
    const requestToken: string = SessionStore.getToken();
    try {
      const options: http.HttpRequestOptions = {
        customMethod: 'PATCH',
        header: this.buildHeaders(path),
        expectDataType: http.HttpDataType.STRING,
        connectTimeout: 10000,
        readTimeout: 30000,
      };
      if (body !== undefined) {
        options.extraData = JSON.stringify(body);
      }
      const response: http.HttpResponse = await httpRequest.request(
        `${this.baseUrl}${path}`,
        options
      );
      if (requestToken !== SessionStore.getToken()) throw new ApiError('SESSION_CHANGED', '登录状态已变化，请重新进入原任务核对处理结果', 409);
      if (isSuccessCode('PATCH', response.responseCode)) {
        const result: string = response.result as string;
        return JSON.parse(result) as T;
      } else if (isNoContent(response.responseCode)) {
        return undefined as T;
      } else {
        const errBody: string = response.result as string;
        this.handleResponseError(path, response.responseCode, errBody);
      }
    } catch (e) {
      if (e instanceof ApiError) {
        throw e;
      }
      const errMsg = e instanceof Error ? e.message : (typeof e === 'string' ? e : '');
      if (errMsg.toLowerCase().includes('timeout') || errMsg.includes('timed out')) {
        throw new ApiError('REQUEST_TIMEOUT', '请求处理超时，请刷新查看是否已完成或重试', 408);
      }
      throw new ApiError('NETWORK_ERROR', '网络连接失败，请检查网络设置');
    } finally {
      httpRequest.destroy();
    }
  }

  // @ohos.net.http 的 RequestMethod 没有 DELETE，与 PATCH 一样用 customMethod；
  // 删除成功返回 204 无正文，不能按 JSON 解析，由 isNoContent 单独判定。
  async delete<T>(path: string, confirmationId: string = '', expectedVersion: string = ''): Promise<T> {
    const httpRequest = http.createHttp();
    const requestToken: string = SessionStore.getToken();
    const headers: Record<string, string> = this.buildHeaders(path);
    if (confirmationId !== '') { headers['X-Project-Delete-Confirmation'] = confirmationId; headers['If-Match'] = expectedVersion; }
    try {
      const response: http.HttpResponse = await httpRequest.request(
        `${this.baseUrl}${path}`,
        {
          customMethod: 'DELETE',
          header: headers,
          expectDataType: http.HttpDataType.STRING,
          connectTimeout: 10000,
          readTimeout: 30000,
        }
      );
      if (requestToken !== SessionStore.getToken()) throw new ApiError('SESSION_CHANGED', '登录状态已变化，请重新进入原任务核对处理结果', 409);
      if (isSuccessCode('DELETE', response.responseCode)) {
        const result: string = response.result as string;
        return JSON.parse(result) as T;
      } else if (isNoContent(response.responseCode)) {
        return undefined as T;
      } else {
        const errBody: string = response.result as string;
        this.handleResponseError(path, response.responseCode, errBody);
      }
    } catch (e) {
      if (e instanceof ApiError) {
        throw e;
      }
      const errMsg = e instanceof Error ? e.message : (typeof e === 'string' ? e : '');
      if (errMsg.toLowerCase().includes('timeout') || errMsg.includes('timed out')) {
        throw new ApiError('REQUEST_TIMEOUT', '请求处理超时，请刷新查看是否已完成或重试', 408);
      }
      throw new ApiError('NETWORK_ERROR', '网络连接失败，请检查网络设置');
    } finally {
      httpRequest.destroy();
    }
  }
}
