import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getAuth } from '@/lib/auth';
import bcrypt from 'bcryptjs';

export async function POST(req: NextRequest) {
  const session = await getAuth();
  if (!session?.user) {
    return NextResponse.json({ error: 'Não autenticado' }, { status: 401 });
  }

  const { password } = await req.json();
  if (!password || typeof password !== 'string') {
    return NextResponse.json({ error: 'Senha/PIN não informado' }, { status: 400 });
  }

  const user = await prisma.user.findUnique({
    where: { username: session.user.email! },
  });

  if (!user || !user.acesso_financeiro) {
    return NextResponse.json({ error: 'Acesso não autorizado' }, { status: 403 });
  }

  const isUserPasswordMatch = await bcrypt.compare(password, user.password);
  const configuredPin = process.env.FINANCEIRO_PIN?.trim();
  const isPinMatch = Boolean(configuredPin && password === configuredPin);

  if (isUserPasswordMatch || isPinMatch) {
    return NextResponse.json({ ok: true, message: 'Acesso liberado' });
  }

  return NextResponse.json({ error: 'Senha ou PIN incorreto' }, { status: 401 });
}
