export const categories = {
  bug: "使用问题",
  idea: "产品建议",
  account: "账号与隐私",
  rights: "版权与内容投诉",
};

export function parseFeedback(input: unknown) {
  if (!input || typeof input !== "object") return null;
  const { category, message, contact: rawContact } = input as Record<string, unknown>;
  const contact = rawContact ?? "";
  if (typeof category !== "string" || !Object.hasOwn(categories, category) ||
      typeof message !== "string" || typeof contact !== "string") return null;
  const text = message.trim(), email = contact.trim();
  if (Array.from(text).length < 5 || text.length > 1500 || text.includes("\0")) return null;
  if (email && (email.length > 254 || !/^[^@\s\0]+@[^@\s\0]+\.[^@\s\0]+$/.test(email))) return null;
  return { category, message: text, contact: email || null };
}
