import { getServerSession, NextAuthOptions, Session } from 'next-auth';
import CredentialsProvider from 'next-auth/providers/credentials';
import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import bcrypt from 'bcryptjs';
import crypto from 'crypto';

const dbEnvSource =
  process.env.DATABASE_URL ||
  process.env.POSTGRES_PRISMA_URL ||
  process.env.POSTGRES_URL ||
  '';

const authSecret =
  process.env.NEXTAUTH_SECRET ||
  process.env.AUTH_SECRET ||
  (dbEnvSource ? crypto.createHash('sha256').update(`nextauth:${dbEnvSource}`).digest('base64') : undefined);

if (authSecret && !process.env.NEXTAUTH_SECRET) {
  process.env.NEXTAUTH_SECRET = authSecret;
}

if (!process.env.NEXTAUTH_URL && process.env.VERCEL_URL) {
  process.env.NEXTAUTH_URL = `https://${process.env.VERCEL_URL}`;
}

export const authOptions: NextAuthOptions = {
  providers: [
    CredentialsProvider({
      name: 'credentials',
      credentials: {
        username: { label: 'Usuário', type: 'text' },
        password: { label: 'Senha', type: 'password' },
      },
      async authorize(credentials) {
        if (!credentials?.username || !credentials?.password) {
          return null;
        }

        const cleanUsername = credentials.username.trim();
        const user = await prisma.user.findFirst({
          where: {
            username: {
              equals: cleanUsername,
              mode: 'insensitive',
            },
          },
        });

        if (!user) return null;

        let passwordMatch = await bcrypt.compare(credentials.password, user.password);
        if (!passwordMatch && credentials.password !== credentials.password.trim()) {
          passwordMatch = await bcrypt.compare(credentials.password.trim(), user.password);
        }

        if (!passwordMatch) return null;

        return {
          id: String(user.id),
          name: user.nome || user.username,
          email: user.username,
          role: user.role || 'ADMIN',
        };
      },
    }),
  ],
  session: {
    strategy: 'jwt',
    maxAge: 8 * 60 * 60, // 8 horas
  },
  pages: {
    signIn: '/login',
  },
  callbacks: {
    async jwt({ token, user }) {
      if (user) {
        token.id = user.id;
        token.role = (user as { role?: string }).role || 'ADMIN';
      }
      return token;
    },
    async session({ session, token }) {
      if (token && session.user) {
        (session.user as { id?: string; role?: string }).id = token.id as string;
        (session.user as { id?: string; role?: string }).role = token.role as string;
      }
      return session;
    },
  },
  secret: authSecret,
};

/**
 * Helper centralizado para obter a sessão autenticada nas rotas de API.
 */
export function getAuth() {
  return getServerSession(authOptions);
}

/**
 * Garante que o usuário esteja autenticado e possua perfil ADMIN para operações de escrita/exclusão.
 */
export async function requireAdmin(): Promise<
  | { session: Session; errorResponse: null }
  | { session: null; errorResponse: NextResponse }
> {
  const session = await getAuth();
  if (!session?.user) {
    return {
      session: null,
      errorResponse: NextResponse.json({ error: 'Não autorizado' }, { status: 401 }),
    };
  }

  const role = (session.user as { role?: string }).role || 'ADMIN';
  if (role !== 'ADMIN') {
    return {
      session: null,
      errorResponse: NextResponse.json(
        { error: 'Acesso restrito a administradores' },
        { status: 403 }
      ),
    };
  }

  return { session, errorResponse: null };
}
