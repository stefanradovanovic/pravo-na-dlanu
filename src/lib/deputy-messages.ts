export const deputyMessagePath = "/api/assembly-deputy-message";
export const deputyMessageOrigin = "https://pravonadlanu.com";
export const deputyMessageDailyLimit = 10;
export const deputyMessageMaxLength = 4000;
export const deputyMessageGuestNickname = "Гост";

export type DeputyMessageStatus =
  "accepted" | "already-contacted" | "daily-limit" | "unavailable";

export type DeputyMessageAllowance = {
  remaining: number;
  resetsAt: number;
};

export type DeputyMessageCounts = Partial<DeputyMessageAllowance> & {
  total?: number;
  contactedToday?: boolean;
};

export type DeputyMessage = {
  id: string;
  nickname?: string;
  text: string;
  sentAt: number;
};
