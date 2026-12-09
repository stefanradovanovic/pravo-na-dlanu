export const assemblyChatHistoryLimit = 30;
export const assemblyChatMessageMaxLength = 250;
export const assemblyChatRestoreMaxLength =
  assemblyChatHistoryLimit * (assemblyChatMessageMaxLength + 7);
export const assemblyChatNicknameMaxLength = 24;
export const assemblyChatTimeoutMinutes = [5, 30, 60] as const;
