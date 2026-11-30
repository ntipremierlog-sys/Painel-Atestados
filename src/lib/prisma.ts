import { PrismaClient } from '@prisma/client';

if (typeof window !== 'undefined') {
  throw new Error('src/lib/prisma.ts é exclusivo do servidor e não pode ser importado no cliente.');
}

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
};

export const prisma =
  globalForPrisma.prisma ??
  new PrismaClient({
    log:
      process.env.NODE_ENV === 'development'
        ? ['warn', 'error']
        : ['error'],
  });

if (process.env.NODE_ENV !== 'production') globalForPrisma.prisma = prisma;
