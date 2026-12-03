export const NOTIFICATION_CHANNELS = Symbol('NOTIFICATION_CHANNELS');

export interface InquiryPayload {
  inquiryId: string;
  fullName: string;
  phone: string;
  email?: string;
  country: string;
  region?: 'EUROPE' | 'ASIA' | 'GULF' | 'OTHER';
  serviceLine: 'RESEARCH' | 'ACADEMIC_HELP' | 'ISLAMIC_TEACHING' | 'GENERAL';
  referenceTitle?: string;
  message: string;
}

export interface ChannelDispatchResult {
  channel: string;
  status: 'READY' | 'SENT' | 'SKIPPED' | 'FAILED';
  redirectUrl?: string;
  error?: string;
}

export interface INotificationChannel {
  readonly name: string;
  isEnabled(): boolean;
  dispatch(payload: InquiryPayload): Promise<ChannelDispatchResult>;
}
