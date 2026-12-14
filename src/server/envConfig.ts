import crypto from 'crypto';

export type AppEnvironment = 'local' | 'staging' | 'production';
export type PaymentGatewayMode = 'sandbox' | 'live';

const ephemeralSessionSecret = crypto.randomBytes(32).toString('hex');
const ephemeralWebhookSecret = 'whsec_sandbox_textswap_local_dev';

export interface RuntimeEnvConfig {
  nodeEnv: string;
  appEnv: AppEnvironment;
  isProduction: boolean;
  paymentMode: PaymentGatewayMode;
  devToolsEnabled: boolean;
  sessionSecret: string;
  paymentWebhookSecret: string;
  sqlitePath: string;
}

export function resolveEnvConfig(
  env: NodeJS.ProcessEnv = process.env
): RuntimeEnvConfig {
  const nodeEnv = (env.NODE_ENV || 'development').trim().toLowerCase();
  const rawAppEnv = (env.APP_ENV || '').trim().toLowerCase();

  let appEnv: AppEnvironment = 'local';
  if (rawAppEnv === 'production' || (rawAppEnv === '' && nodeEnv === 'production')) {
    appEnv = 'production';
  } else if (rawAppEnv === 'staging') {
    appEnv = 'staging';
  }

  const isProduction = nodeEnv === 'production' && appEnv === 'production';
  const paymentMode: PaymentGatewayMode = isProduction ? 'live' : 'sandbox';
  const devToolsEnabled = nodeEnv !== 'production';

  const sessionSecret = env.SESSION_SECRET?.trim() || ephemeralSessionSecret;
  const paymentWebhookSecret =
    env.PAYMENT_WEBHOOK_SECRET?.trim() ||
    (isProduction ? '' : ephemeralWebhookSecret);

  const sqlitePath = env.SQLITE_PATH?.trim() || '.data/textswap.db';

  return {
    nodeEnv,
    appEnv,
    isProduction,
    paymentMode,
    devToolsEnabled,
    sessionSecret,
    paymentWebhookSecret,
    sqlitePath,
  };
}
