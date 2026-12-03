import "server-only";

function required(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Missing required environment variable: ${name}`);
  return value;
}

export const env = {
  get MONGODB_URI() {
    return required("MONGODB_URI");
  },
  get AI_API_KEY() {
    return process.env.AI_API_KEY || process.env.OPENAI_API_KEY || "";
  },
  get AI_BASE_URL() {
    return process.env.AI_BASE_URL || undefined;
  },
  get AI_MODEL() {
    return process.env.AI_MODEL || process.env.OPENAI_MODEL || "gpt-4o-mini";
  },
};
