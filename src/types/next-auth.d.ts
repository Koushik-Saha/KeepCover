import type { Language, Role } from "@prisma/client";

declare module "next-auth" {
  interface Session {
    user: {
      id: string;
      email: string;
      role: Role;
      preferredLanguage: Language;
    };
  }
}
