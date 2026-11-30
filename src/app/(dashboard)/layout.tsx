'use client';

import { useSession } from 'next-auth/react';
import { useRouter, usePathname } from 'next/navigation';
import { useEffect, useState, useRef } from 'react';
import Sidebar from '@/components/Sidebar';
import { Bell, ChevronRight, Home, CheckCircle2, CalendarDays } from 'lucide-react';
import { format } from 'date-fns';
import { ptBR } from 'date-fns/locale';

const ROUTE_LABELS: Record<string, string> = {
  '/': 'Dashboard Executivo',
  '/analise-gerencial': 'Análise Gerencial',
  '/cids-pendentes': 'CIDs Pendentes',
  '/atestados': 'Histórico de Atestados',
  '/atestados/novo': 'Lançar Atestado',
  '/colaboradores': 'Colaboradores',
  '/secoes-pendentes': 'Seções Pendentes',
  '/de-para': 'De-Para de Seção',
  '/importar': 'Central de Importação',
  '/financeiro': 'Impacto Financeiro',
  '/financeiro/tarifas': 'Tarifas por Unidade',
};

function getBreadcrumb(pathname: string): { label: string; href: string }[] {
  if (pathname === '/') return [{ label: 'Dashboard Executivo', href: '/' }];
  const label = ROUTE_LABELS[pathname];
  if (label) return [{ label, href: pathname }];
  const parts = pathname.split('/').filter(Boolean);
  if (parts.length >= 2) {
    const parentPath = '/' + parts[0];
    const parentLabel = ROUTE_LABELS[parentPath];
    const leafLabel = pathname.endsWith('/editar') ? 'Editar Registro' : 'Ficha Detalhada';
    if (parentLabel) {
      return [
        { label: parentLabel, href: parentPath },
        { label: leafLabel, href: pathname },
      ];
    }
  }
  return [{ label: pathname, href: pathname }];
}

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  const { data: session, status } = useSession();
  const router = useRouter();
  const pathname = usePathname();
  const [collapsed, setCollapsed] = useState(false);
  const mainRef = useRef<HTMLElement | null>(null);
  const alertsDropdownRef = useRef<HTMLDivElement | null>(null);

  const breadcrumb = getBreadcrumb(pathname);

  const [alertsCount, setAlertsCount] = useState<number>(0);
  const [pendingSecsCount, setPendingSecsCount] = useState<number>(0);
  const [pendingCidsCount, setPendingCidsCount] = useState<number>(0);
  const [showAlertsDropdown, setShowAlertsDropdown] = useState(false);
  const [alertsList, setAlertsList] = useState<
    Array<{ id: string; title: string; desc: string; type: 'warning' | 'info' | 'danger'; href: string }>
  >([]);

  useEffect(() => {
    async function fetchAlerts() {
      try {
        const [secRes, cidRes] = await Promise.all([
          fetch('/api/secoes?pendentes=true')
            .then((r) => (r.ok ? r.json() : []))
            .catch(() => []),
          fetch('/api/cids/pendentes')
            .then((r) => (r.ok ? r.json() : []))
            .catch(() => []),
        ]);

        const pendingSecs = Array.isArray(secRes) ? secRes.length : 0;
        const pendingCids = Array.isArray(cidRes) ? cidRes.length : 0;

        setPendingSecsCount(pendingSecs);
        setPendingCidsCount(pendingCids);

        const list: Array<{
          id: string;
          title: string;
          desc: string;
          type: 'warning' | 'info' | 'danger';
          href: string;
        }> = [];

        if (pendingSecs > 0) {
          list.push({
            id: 'sec',
            title: 'Mapeamento de Seções Pendente',
            desc: `${pendingSecs} seção(ões) bruta(s) aguardando vínculo no De-Para.`,
            type: 'warning',
            href: '/secoes-pendentes',
          });
        }

        if (pendingCids > 0) {
          list.push({
            id: 'cid',
            title: 'CIDs Aguardando Referência OMS',
            desc: `${pendingCids} código(s) de CID pendentes no catálogo.`,
            type: 'info',
            href: '/cids-pendentes',
          });
        }

        setAlertsList(list);
        setAlertsCount(pendingSecs + pendingCids);
      } catch (e) {
        console.error('Erro ao buscar alertas:', e);
      }
    }

    if (status === 'authenticated') {
      fetchAlerts();
    }
  }, [status, pathname]);

  useEffect(() => {
    if (!showAlertsDropdown) return;
    function handleClickOutside(event: MouseEvent) {
      if (alertsDropdownRef.current && !alertsDropdownRef.current.contains(event.target as Node)) {
        setShowAlertsDropdown(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [showAlertsDropdown]);

  useEffect(() => {
    if (status === 'unauthenticated') {
      router.push('/login');
    }
  }, [status, router]);

  useEffect(() => {
    const saved = localStorage.getItem('sidebar_collapsed');
    if (saved !== null) {
      setCollapsed(saved === 'true');
    }
  }, []);

  useEffect(() => {
    if (!mainRef.current) return;
    let animationFrameId: number;

    const observer = new ResizeObserver(() => {
      animationFrameId = requestAnimationFrame(() => {
        window.dispatchEvent(new Event('resize'));
      });
    });

    observer.observe(mainRef.current);

    return () => {
      observer.disconnect();
      if (animationFrameId) cancelAnimationFrame(animationFrameId);
    };
  }, []);

  useEffect(() => {
    const triggerResize = () => {
      window.dispatchEvent(new Event('resize'));
    };

    triggerResize();
    const t1 = setTimeout(triggerResize, 50);
    const t2 = setTimeout(triggerResize, 150);
    const t3 = setTimeout(triggerResize, 260);
    const t4 = setTimeout(triggerResize, 350);

    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
      clearTimeout(t3);
      clearTimeout(t4);
    };
  }, [collapsed]);

  const handleToggle = () => {
    setCollapsed((prev) => {
      const next = !prev;
      localStorage.setItem('sidebar_collapsed', String(next));
      return next;
    });
  };

  if (status === 'loading') {
    return (
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          minHeight: '100vh',
          background: 'var(--bg-primary)',
        }}
      >
        <div className="spinner" style={{ width: '32px', height: '32px' }} />
      </div>
    );
  }

  if (!session) return null;

  const userName = session.user?.name || 'Administrador';
  const userRole = (session.user as { role?: string })?.role === 'VIEWER' ? 'Consulta' : 'Administrador';
  const userInitials = userName
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((n) => n[0]?.toUpperCase())
    .join('');

  const todayLabel = format(new Date(), "dd 'de' MMM, yyyy", { locale: ptBR });

  return (
    <div className={`app-layout ${collapsed ? 'sidebar-collapsed' : ''}`}>
      <Sidebar
        collapsed={collapsed}
        onToggle={handleToggle}
        pendingCount={pendingSecsCount}
        pendingCidCount={pendingCidsCount}
      />
      <main ref={mainRef} className={`main-content ${collapsed ? 'collapsed' : ''}`}>
        <div className="dashboard-container">
          <div className="dashboard-canvas">
            {/* Topbar Executiva */}
            <header className="canvas-topbar">
              {/* Breadcrumb dinâmico */}
              <nav style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '13px' }}>
                <button
                  type="button"
                  onClick={() => router.push('/')}
                  title="Início"
                  style={{
                    background: '#f8fafc',
                    border: '1px solid #e2e8f0',
                    cursor: 'pointer',
                    color: '#475569',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    width: '30px',
                    height: '30px',
                    borderRadius: '9px',
                    transition: 'all 0.15s ease',
                  }}
                >
                  <Home size={14} />
                </button>
                {breadcrumb.map((crumb, i) => (
                  <span key={crumb.href} style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <ChevronRight size={13} style={{ color: '#cbd5e1' }} />
                    {i === breadcrumb.length - 1 ? (
                      <span
                        style={{
                          color: '#0f172a',
                          fontWeight: 700,
                          background: '#f8fafc',
                          border: '1px solid #e2e8f0',
                          padding: '4px 10px',
                          borderRadius: '8px',
                          fontSize: '12.5px',
                        }}
                      >
                        {crumb.label}
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => router.push(crumb.href)}
                        style={{
                          background: 'none',
                          border: 'none',
                          cursor: 'pointer',
                          color: '#64748b',
                          fontWeight: 600,
                          padding: '3px 6px',
                          borderRadius: '6px',
                          fontSize: '12.5px',
                        }}
                      >
                        {crumb.label}
                      </button>
                    )}
                  </span>
                ))}
              </nav>

              {/* Ações da Topbar */}
              <div ref={alertsDropdownRef} className="canvas-topbar-actions" style={{ position: 'relative' }}>
                {/* Data atual discreta */}
                <div
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '6px',
                    padding: '7px 12px',
                    borderRadius: '11px',
                    background: '#f8fafc',
                    border: '1px solid #e2e8f0',
                    fontSize: '12px',
                    fontWeight: 600,
                    color: '#64748b',
                  }}
                >
                  <CalendarDays size={14} style={{ color: '#2563eb' }} />
                  <span>{todayLabel}</span>
                </div>

                {/* Botão de Alertas Ativos */}
                <button
                  type="button"
                  className="icon-btn-circle"
                  title="Central de Alertas & Pendências"
                  onClick={() => setShowAlertsDropdown((prev) => !prev)}
                  style={{
                    position: 'relative',
                    background: showAlertsDropdown ? '#eff6ff' : '#ffffff',
                    borderColor: showAlertsDropdown ? '#93c5fd' : '#e2e8f0',
                    color: showAlertsDropdown ? '#1d4ed8' : '#475569',
                  }}
                >
                  <Bell size={17} />
                  {alertsCount > 0 && (
                    <span
                      style={{
                        position: 'absolute',
                        top: '-4px',
                        right: '-4px',
                        minWidth: '18px',
                        height: '18px',
                        borderRadius: '999px',
                        background: '#ef4444',
                        color: '#ffffff',
                        fontSize: '10px',
                        fontWeight: 800,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        padding: '0 4px',
                        boxShadow: '0 2px 6px rgba(239, 68, 68, 0.4)',
                        border: '2px solid #ffffff',
                      }}
                    >
                      {alertsCount}
                    </span>
                  )}
                </button>

                {/* Dropdown Flutuante de Central de Alertas */}
                {showAlertsDropdown && (
                  <div
                    style={{
                      position: 'absolute',
                      top: '50px',
                      right: '0',
                      width: '360px',
                      background: '#ffffff',
                      borderRadius: '18px',
                      border: '1px solid #e2e8f0',
                      boxShadow: '0 20px 40px -12px rgba(15, 23, 42, 0.18)',
                      zIndex: 999,
                      overflow: 'hidden',
                      animation: 'fadeIn 0.16s ease-out',
                    }}
                  >
                    <div
                      style={{
                        padding: '15px 18px',
                        background: 'linear-gradient(135deg, #0f172a 0%, #1e3a8a 100%)',
                        color: '#ffffff',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '13.5px', fontWeight: 700 }}>
                        <Bell size={15} style={{ color: '#60a5fa' }} /> Central de Alertas
                      </div>
                      <span
                        style={{
                          fontSize: '11px',
                          background: 'rgba(255, 255, 255, 0.16)',
                          padding: '2px 9px',
                          borderRadius: '999px',
                          fontWeight: 700,
                        }}
                      >
                        {alertsList.length} pendência(s)
                      </span>
                    </div>

                    <div style={{ maxHeight: '320px', overflowY: 'auto', padding: '6px 0' }}>
                      {alertsList.length === 0 ? (
                        <div style={{ padding: '28px 20px', textAlign: 'center', color: '#64748b', fontSize: '13px' }}>
                          <div
                            style={{
                              width: '40px',
                              height: '40px',
                              borderRadius: '12px',
                              background: '#ecfdf5',
                              color: '#059669',
                              display: 'inline-flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              marginBottom: '10px',
                            }}
                          >
                            <CheckCircle2 size={20} />
                          </div>
                          <div style={{ fontWeight: 700, color: '#0f172a', marginBottom: '2px' }}>Tudo em dia</div>
                          <div>Nenhuma pendência cadastral de seção ou CID.</div>
                        </div>
                      ) : (
                        alertsList.map((item) => (
                          <div
                            key={item.id}
                            onClick={() => {
                              setShowAlertsDropdown(false);
                              router.push(item.href);
                            }}
                            style={{
                              padding: '13px 18px',
                              borderBottom: '1px solid #f1f5f9',
                              cursor: 'pointer',
                              display: 'flex',
                              gap: '12px',
                              alignItems: 'flex-start',
                            }}
                          >
                            <div
                              style={{
                                width: '9px',
                                height: '9px',
                                borderRadius: '50%',
                                background:
                                  item.type === 'warning'
                                    ? '#f59e0b'
                                    : item.type === 'danger'
                                      ? '#ef4444'
                                      : '#2563eb',
                                marginTop: '5px',
                                flexShrink: 0,
                              }}
                            />
                            <div style={{ flex: 1 }}>
                              <div style={{ fontSize: '13px', fontWeight: 700, color: '#0f172a', marginBottom: '2px' }}>
                                {item.title}
                              </div>
                              <div style={{ fontSize: '12px', color: '#64748b', lineHeight: 1.4 }}>{item.desc}</div>
                            </div>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                )}

                {/* Badge Executivo do Usuário */}
                <div className="user-profile-badge">
                  <div
                    style={{
                      width: '32px',
                      height: '32px',
                      borderRadius: '10px',
                      background: 'linear-gradient(135deg, #0f172a 0%, #2563eb 100%)',
                      color: '#ffffff',
                      fontSize: '12px',
                      fontWeight: 800,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      boxShadow: '0 2px 6px rgba(37, 99, 235, 0.25)',
                    }}
                  >
                    {userInitials || 'AD'}
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column' }}>
                    <span style={{ fontSize: '12.5px', fontWeight: 700, color: '#0f172a', lineHeight: 1.15 }}>
                      {userName}
                    </span>
                    <span style={{ fontSize: '10.5px', color: '#64748b', fontWeight: 600 }}>
                      {userRole} · Premier
                    </span>
                  </div>
                </div>
              </div>
            </header>

            {/* Conteúdo da Página */}
            {children}
          </div>
        </div>
      </main>
    </div>
  );
}
