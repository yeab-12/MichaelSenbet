import { isProductionEnv, isRealEnvValue, isValidEmailAddress } from './env.ts';

export interface EmailPayload {
  to: string;
  subject: string;
  text: string;
  html?: string;
}

export interface EmailDeliveryResult {
  delivered: boolean;
  configured?: boolean;
  provider: string;
  messageId?: string;
  attempts?: number;
  error?: string;
}

export interface EmailProvider {
  readonly name: string;
  readonly isConfigured?: boolean;
  sendEmail(payload: EmailPayload): Promise<EmailDeliveryResult>;
}

export function isEmailDeliveryConfigured(provider: EmailProvider): boolean {
  if (provider.isConfigured === false) return false;
  return provider.name !== 'disabled' && provider.name !== 'unconfigured-prod';
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export class ConsoleEmailProvider implements EmailProvider {
  public readonly name = 'console-dev';
  public readonly isConfigured = true;

  async sendEmail(payload: EmailPayload): Promise<EmailDeliveryResult> {
    const messageId = `dev-mail-${Date.now()}`;
    console.log(
      [
        '================ EMAIL DELIVERY (DEV FALLBACK) ================',
        `To: ${payload.to}`,
        `Subject: ${payload.subject}`,
        `Message-Id: ${messageId}`,
        '--------------------------------------------------------------',
        payload.text,
        '==============================================================',
      ].join('\n')
    );
    return { delivered: true, configured: true, provider: this.name, messageId, attempts: 1 };
  }
}

export class DisabledEmailProvider implements EmailProvider {
  public readonly name: string = 'disabled';
  public readonly isConfigured = false;

  async sendEmail(_payload: EmailPayload): Promise<EmailDeliveryResult> {
    return {
      delivered: false,
      configured: false,
      provider: this.name,
      attempts: 0,
      error:
        'Transactional email delivery is currently disabled (RESEND_API_KEY and verified EMAIL_FROM domain are not configured).',
    };
  }
}

// Preserved alias for backwards compatibility with earlier imports/tests
export class FailClosedEmailProvider extends DisabledEmailProvider {
  public override readonly name: string = 'unconfigured-prod';
  public override readonly isConfigured = false;
}

export interface ResendOptions {
  maxAttempts?: number;
  baseDelayMs?: number;
}

export class ResendEmailProvider implements EmailProvider {
  public readonly name = 'resend';
  public readonly isConfigured = true;
  private readonly apiKey: string;
  private readonly fromAddress: string;
  private readonly maxAttempts: number;
  private readonly baseDelayMs: number;

  constructor(apiKey: string, fromAddress: string, options: ResendOptions = {}) {
    this.apiKey = apiKey;
    this.fromAddress = fromAddress;
    this.maxAttempts = Math.max(1, Math.min(5, options.maxAttempts ?? 3));
    this.baseDelayMs = Math.max(10, options.baseDelayMs ?? 300);
  }

  async sendEmail(payload: EmailPayload): Promise<EmailDeliveryResult> {
    let lastError = 'Unknown delivery failure';

    for (let attempt = 1; attempt <= this.maxAttempts; attempt++) {
      try {
        const response = await fetch('https://api.resend.com/emails', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${this.apiKey}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            from: this.fromAddress,
            to: [payload.to],
            subject: payload.subject,
            text: payload.text,
            html: payload.html || payload.text.replace(/\n/g, '<br/>'),
          }),
        });

        if (response.ok) {
          let data: { id?: string } = {};
          try {
            data = (await response.json()) as { id?: string };
          } catch {
            data = {};
          }
          if (typeof data.id === 'string' && data.id.trim().length > 0) {
            return {
              delivered: true,
              configured: true,
              provider: this.name,
              messageId: data.id.trim(),
              attempts: attempt,
            };
          }
          lastError = 'Provider returned 2xx without message id confirmation';
          return {
            delivered: false,
            configured: true,
            provider: this.name,
            attempts: attempt,
            error: lastError,
          };
        }

        const errText = await response.text().catch(() => '');
        lastError = `HTTP ${response.status}: ${errText || response.statusText || 'Resend error'}`.slice(0, 300);

        // Retry only on transient rate-limit (429) or server errors (5xx)
        const isTransient = response.status === 429 || response.status >= 500;
        if (!isTransient || attempt === this.maxAttempts) {
          return {
            delivered: false,
            configured: true,
            provider: this.name,
            attempts: attempt,
            error: lastError,
          };
        }
      } catch (err) {
        lastError = err instanceof Error ? err.message : String(err);
        if (attempt === this.maxAttempts) {
          return {
            delivered: false,
            configured: true,
            provider: this.name,
            attempts: attempt,
            error: lastError,
          };
        }
      }

      const backoffMs = this.baseDelayMs * Math.pow(2, attempt - 1);
      await sleep(backoffMs);
    }

    return {
      delivered: false,
      configured: true,
      provider: this.name,
      attempts: this.maxAttempts,
      error: lastError,
    };
  }
}

export function resolveEmailProvider(): EmailProvider {
  const apiKey = process.env.RESEND_API_KEY?.trim();
  const from = process.env.EMAIL_FROM?.trim();
  const isDefaultPlaceholderFrom =
    Boolean(from && (from.toLowerCase().includes('yourdomain.org') || from.toLowerCase().includes('example.com')));

  if (isRealEnvValue(apiKey) && !isDefaultPlaceholderFrom && isValidEmailAddress(from)) {
    return new ResendEmailProvider(apiKey!, from!);
  }
  if (isProductionEnv()) {
    return new DisabledEmailProvider();
  }
  return new ConsoleEmailProvider();
}
