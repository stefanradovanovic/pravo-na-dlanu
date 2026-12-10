export const assemblyChatHistoryLimit = 30;
export const assemblyChatMessageMaxLength = 250;
export const assemblyChatRestoreMaxLength =
  assemblyChatHistoryLimit * (assemblyChatMessageMaxLength + 7);
export const assemblyChatNicknameMaxLength = 24;
export const assemblyChatNicknameStorageKey = "chat-name";
export function readAssemblyChatNickname() {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage.getItem(assemblyChatNicknameStorageKey) || null;
  } catch {
    return null;
  }
}
export const assemblyChatNicknamePattern = new RegExp(
  String.raw`^[\p{L}\d][\p{L}\d _-]{1,${assemblyChatNicknameMaxLength - 1}}$`,
  "u",
);
export const assemblyChatTimeoutMinutes = [5, 30, 60] as const;
