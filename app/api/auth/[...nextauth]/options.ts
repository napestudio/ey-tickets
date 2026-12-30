import CredentialsProvider from "next-auth/providers/credentials";
import { NextAuthOptions } from "next-auth";
import { JWT } from "next-auth/jwt";

import { prisma } from "@/lib/prisma";
import { getSessionMembership } from "@/lib/api/auth-membership";
import { mapMembershipToToken } from "@/lib/auth/session-membership";

import bcrypt from "bcryptjs";

export const authOptions: NextAuthOptions = {
  // Email + password only. Google sign-in was never used and was removed
  // (2026-12-30) together with the Prisma adapter, which only served OAuth
  // accounts. Users are created by registerUser (invitation flow).
  providers: [
    CredentialsProvider({
      name: "Credentials",
      credentials: {
        email: { label: "Email", type: "email", placeholder: "E-mail" },
        password: { label: "Password", type: "password" },
      },
      async authorize(credentials) {
        if (!credentials?.email || !credentials.password) return null;
        const user = await prisma.user.findUnique({
          where: { email: credentials.email },
          select: { id: true, email: true, name: true, image: true, password: true },
        });

        // A user without password cannot log in with credentials: reject
        // instead of letting bcrypt throw.
        if (!user?.password || !user.email) return null;

        const valid = await bcrypt.compare(credentials.password, user.password);
        if (!valid) return null;

        // The jwt callback only needs the id; membership is loaded there.
        return { id: user.id, email: user.email, name: user.name, image: user.image };
      },
    }),
  ],

  pages: {
    signIn: "/ingresar",
    signOut: "/",
    error: "/ingresar",
  },
  session: {
    strategy: "jwt",
  },
  callbacks: {
    async jwt({ token, user }) {
      if (user) {
        token.id = user.id;
      }

      // Cargar datos de membresía en cada lectura de sesión (1 sola query).
      // A propósito sin TTL: borrar un usuario o cambiarle el rol tiene que
      // aplicar en el próximo request (computadoras compartidas).
      if (token.id) {
        const membership = await getSessionMembership(token.id as string);

        if (membership) {
          const fields = mapMembershipToToken(membership);
          token.producerId = fields.producerId;
          token.producerStatus = fields.producerStatus;
          token.role = fields.role;
          token.emailVerified = fields.emailVerified;
        } else {
          // El usuario fue eliminado de la DB — invalidar la sesión
          return null as unknown as JWT;
        }
      }

      return token;
    },

    async session({ session, token }) {
      if (session?.user && token) {
        session.user.id = token.id as string;
        session.user.producerId = token.producerId as string | null;
        session.user.producerStatus = token.producerStatus as string | null;
        session.user.role = token.role;
        session.user.isSuperAdmin = token.role === "SUPERADMIN";
        session.user.emailVerified = token.emailVerified as Date | null;
      }
      return session;
    },
  },

  logger: {
    error(code, metadata) {
      // Expected: when a user was deleted the jwt callback returns null, so
      // next-auth cannot re-encode the token ("JWT Claims Set MUST be an
      // object"), clears the session cookie — the logout we want — and logs
      // it as JWT_SESSION_ERROR. Silence only that case.
      if (
        code === "JWT_SESSION_ERROR" &&
        metadata instanceof Error &&
        metadata.message.includes("JWT Claims Set")
      ) {
        return;
      }
      console.error(
        `[next-auth][error][${code}]`,
        `\nhttps://next-auth.js.org/errors#${code.toLowerCase()}`,
        metadata instanceof Error
          ? { name: metadata.name, message: metadata.message, stack: metadata.stack }
          : metadata,
      );
    },
  },
  secret: process.env.NEXTAUTH_SECRET,
};

/**
 * NOTA:
 * Los usuarios se crean con registerUser (flujo de invitación), que los asocia
 * a la productora (ProducerMember) con el rol de la invitación.
 * SUPERADMINs (isSuperAdmin: true) no tienen ProducerMember.
 * El JWT incluye: id, producerId, producerStatus, role, emailVerified.
 */
