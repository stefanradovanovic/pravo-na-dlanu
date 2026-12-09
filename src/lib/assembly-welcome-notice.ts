export const welcomeTitleMaxLength = 80;
export const welcomeBodyMaxLength = 600;

export type AssemblyWelcomeNotice = {
  id: string;
  title: string;
  body: string;
};

export function parseWelcomeNotice(value: unknown) {
  if (
    !value ||
    typeof value !== "object" ||
    !("title" in value) ||
    !("body" in value) ||
    typeof value.title !== "string" ||
    typeof value.body !== "string"
  )
    return null;

  const title = value.title.trim();
  const body = value.body.replaceAll("\r\n", "\n").trim();
  if (
    !title ||
    title.length > welcomeTitleMaxLength ||
    /\p{Cc}/u.test(title) ||
    !body ||
    body.length > welcomeBodyMaxLength ||
    /\p{Cc}/u.test(body.replaceAll("\n", ""))
  )
    return null;

  return { title, body };
}
