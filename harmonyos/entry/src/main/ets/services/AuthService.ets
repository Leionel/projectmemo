import { ApiClient } from './ApiClient';
import { LoginInput, LoginResponse, MeResponse, AccountCapabilities, RegisterInput, RegisterResponse, AccountEmailInput, AccountMessage } from '../models/Auth';
import { ApiError } from '../models/Project';
import { SessionStore } from './SessionStore';

/** 注销请求体：服务端要求输入当前密码并显式确认。 */
class DeleteAccountInput {
  password: string = '';
  confirmText: string = '确认注销';
}

/** 意见反馈请求体；contact 为空时服务端按未填写处理。 */
class FeedbackInput {
  category: string = '';
  content: string = '';
  contact: string = '';
}

/** 今日云端额度与全局熔断状态。 */
export class AccountQuota {
  accountLimitApplies: boolean = true;
  day: string = '';
  dailyUsed: number = 0;
  dailyLimit: number = 0;
  remaining: number = 0;
  globalProtectionActive: boolean = false;
}

export class AuthService {
  private client: ApiClient = new ApiClient();

  /**
   * 提交用户名与密码进行身份认证。
   * 成功后自动将 Token、有效期及用户信息写入 SessionStore。
   */
  async login(input: LoginInput): Promise<LoginResponse> {
    const response = await this.client.post<LoginResponse>('/api/auth/login', input);
    if (response !== undefined && response.accessToken !== '' && response.expiresAt !== '' && response.user !== undefined && response.user.id !== '') {
      await SessionStore.saveSession(response.accessToken, response.expiresAt, response.user);
    } else {
      throw new ApiError('INVALID_LOGIN_RESPONSE', '登录未完成，请稍后重试', 502);
    }
    return response;
  }

  /** 服务端确认撤销后才清除本地凭证；失败时保留 Token 供用户重试。 */
  async logout(): Promise<void> {
    await this.client.post<Object>('/api/auth/logout', undefined);
    await SessionStore.clearSession();
  }

  /** 自助注销账号：服务端删除账号与会话，客户端在成功后清理本地会话与桌面卡片快照。 */
  async deleteAccount(password: string): Promise<void> {
    const input: DeleteAccountInput = new DeleteAccountInput();
    input.password = password;
    await this.client.post<Object>('/api/auth/delete-account', input);
  }

  /** 个人数据副本导出：返回服务端生成的 JSON 文本，由界面负责分享或复制。 */
  async exportAccountData(): Promise<string> {
    return this.client.getText('/api/auth/export-data');
  }

  /** 应用内意见反馈：服务端按北京时间每日限额。 */
  async submitFeedback(category: string, content: string, contact: string): Promise<void> {
    const input: FeedbackInput = new FeedbackInput();
    input.category = category;
    input.content = content;
    input.contact = contact;
    await this.client.post<Object>('/api/feedback', input);
  }

  /** 透明配额查询：今日账号云端额度与全局熔断状态。 */
  async getQuota(): Promise<AccountQuota> {
    return this.client.get<AccountQuota>('/api/auth/quota');
  }

  /**
   * 获取当前已认证用户信息及被授权的项目列表。
   */
  async getMe(): Promise<MeResponse> {
    return await this.client.get<MeResponse>('/api/auth/me');
  }

  async capabilities(): Promise<AccountCapabilities> {
    return this.client.get<AccountCapabilities>('/api/auth/capabilities');
  }

  /** Registration never creates a local session; email verification comes first. */
  async register(input: RegisterInput): Promise<RegisterResponse> {
    return this.client.post<RegisterResponse>('/api/auth/register', input);
  }

  async resendVerification(input: AccountEmailInput): Promise<AccountMessage> {
    return this.client.post<AccountMessage>('/api/auth/resend-verification', input);
  }

  async requestPasswordReset(input: AccountEmailInput): Promise<AccountMessage> {
    return this.client.post<AccountMessage>('/api/auth/forgot-password', input);
  }
}
