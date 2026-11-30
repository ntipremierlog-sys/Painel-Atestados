'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { signOut, useSession } from 'next-auth/react';
import {
  LayoutDashboard,
  Users,
  FilePlus,
  AlertTriangle,
  ArrowLeftRight,
  Upload,
  LogOut,
  History,
  BarChart3,
  Stethoscope,
  ChevronLeft,
  ChevronRight,
  TrendingDown,
  DollarSign,
} from 'lucide-react';

interface NavItem {
  href: string;
  label: string;
  icon: React.ComponentType<{ size?: number; style?: React.CSSProperties }>;
  badge?: boolean;
  cidBadge?: boolean;
}

interface NavSection {
  section: string;
  items: NavItem[];
}

const navItems: NavSection[] = [
  {
    section: 'VISÃO GERAL',
    items: [{ href: '/', label: 'Dashboard', icon: LayoutDashboard }],
  },
  {
    section: 'INTELIGÊNCIA & CIDs',
    items: [
      { href: '/analise-gerencial', label: 'Análise Gerencial', icon: BarChart3 },
      { href: '/cids-pendentes', label: 'CIDs Pendentes', icon: Stethoscope, cidBadge: true },
    ],
  },
  {
    section: 'ATESTADOS',
    items: [
      { href: '/atestados/novo', label: 'Lançar Atestado', icon: FilePlus },
      { href: '/atestados', label: 'Histórico', icon: History },
    ],
  },
  {
    section: 'CADASTROS & UNIDADES',
    items: [
      { href: '/colaboradores', label: 'Colaboradores', icon: Users },
      { href: '/secoes-pendentes', label: 'Seções Pendentes', icon: AlertTriangle, badge: true },
      { href: '/de-para', label: 'De-Para de Seção', icon: ArrowLeftRight },
    ],
  },
  {
    section: 'INTEGRAÇÃO RM',
    items: [{ href: '/importar', label: 'Importar Base', icon: Upload }],
  },
];

interface SidebarProps {
  collapsed: boolean;
  onToggle: () => void;
  pendingCount?: number;
  pendingCidCount?: number;
}

export default function Sidebar({
  collapsed,
  onToggle,
  pendingCount = 0,
  pendingCidCount = 0,
}: SidebarProps) {
  const pathname = usePathname();
  const { data: session } = useSession();
  const [acessoFinanceiro, setAcessoFinanceiro] = useState(false);

  useEffect(() => {
    fetch('/api/financeiro/acesso')
      .then((r) => r.json())
      .then((data) => setAcessoFinanceiro(data.acesso === true))
      .catch(() => {});
  }, []);

  const userName = session?.user?.name || 'Administrador';
  const userInitials = userName
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((n) => n[0]?.toUpperCase())
    .join('');

  return (
    <aside className={`sidebar ${collapsed ? 'collapsed' : ''}`}>
      {/* Header com Logo e Botão de Expandir/Recolher */}
      <div
        className="sidebar-logo"
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: collapsed ? 'center' : 'space-between',
          padding: collapsed ? '14px 8px' : '16px 16px',
          minHeight: '86px',
          gap: '8px',
        }}
      >
        {collapsed ? (
          <button
            type="button"
            onClick={onToggle}
            title="Clique para expandir o menu lateral"
            style={{
              width: '48px',
              height: '48px',
              borderRadius: '14px',
              background: '#ffffff',
              border: '1px solid #e2e8f0',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: 'pointer',
              boxShadow: '0 2px 8px rgba(15, 23, 42, 0.06)',
              padding: '5px',
              overflow: 'hidden',
            }}
          >
            <img
              src="/premier-logo-clean-white.png"
              alt="Premier Logistics"
              style={{ width: '100%', height: '100%', objectFit: 'contain' }}
            />
          </button>
        ) : (
          <Link
            href="/"
            style={{
              display: 'flex',
              alignItems: 'center',
              flex: 1,
              minWidth: 0,
              textDecoration: 'none',
            }}
          >
            <img
              src="/premier-logo-clean-white.png"
              alt="Premier Logistics"
              style={{
                width: '100%',
                maxHeight: '58px',
                objectFit: 'contain',
              }}
            />
          </Link>
        )}

        {!collapsed && (
          <button
            type="button"
            onClick={onToggle}
            title="Recolher menu lateral"
            style={{
              background: '#f8fafc',
              border: '1px solid #e2e8f0',
              borderRadius: '9px',
              width: '30px',
              height: '30px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: 'pointer',
              color: '#64748b',
              flexShrink: 0,
              transition: 'all 0.16s ease',
            }}
          >
            <ChevronLeft size={16} />
          </button>
        )}
      </div>

      {collapsed && (
        <div style={{ display: 'flex', justifyContent: 'center', paddingTop: '8px' }}>
          <button
            type="button"
            onClick={onToggle}
            title="Expandir menu lateral"
            style={{
              background: '#f8fafc',
              border: '1px solid #e2e8f0',
              borderRadius: '8px',
              width: '32px',
              height: '26px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: 'pointer',
              color: '#64748b',
            }}
          >
            <ChevronRight size={15} />
          </button>
        </div>
      )}

      {/* Navigation */}
      <nav className="sidebar-nav" style={{ padding: collapsed ? '12px 10px' : '16px 12px' }}>
        {navItems.map((section) => (
          <div key={section.section} className="nav-section" style={{ marginBottom: collapsed ? '10px' : '16px' }}>
            {!collapsed ? (
              <div className="nav-section-label">{section.section}</div>
            ) : (
              <div style={{ height: '1px', background: '#f1f5f9', margin: '8px 6px' }} />
            )}

            {section.items.map((item) => {
              const isActive =
                item.href === '/'
                  ? pathname === '/'
                  : item.href === '/atestados'
                    ? pathname === '/atestados' || (pathname.startsWith('/atestados/') && pathname !== '/atestados/novo')
                    : pathname.startsWith(item.href);
              const Icon = item.icon;

              return (
                <Link
                  key={item.href}
                  href={item.href}
                  title={collapsed ? item.label : undefined}
                  className={`nav-item ${isActive ? 'active' : ''}`}
                  style={{
                    justifyContent: collapsed ? 'center' : 'flex-start',
                    padding: collapsed ? '11px 8px' : '10px 13px',
                  }}
                >
                  <Icon
                    size={18}
                    style={{
                      minWidth: '18px',
                      color: isActive ? '#ffffff' : '#64748b',
                      transition: 'color 0.16s ease',
                    }}
                  />
                  {!collapsed && <span className="truncate">{item.label}</span>}

                  {item.badge && pendingCount > 0 && (
                    <span
                      className="nav-badge"
                      style={
                        collapsed
                          ? {
                              position: 'absolute',
                              top: '4px',
                              right: '4px',
                              fontSize: '9px',
                              padding: '1px 5px',
                              minWidth: '15px',
                            }
                          : undefined
                      }
                    >
                      {pendingCount}
                    </span>
                  )}

                  {item.cidBadge && pendingCidCount > 0 && (
                    <span
                      className="nav-badge"
                      style={{
                        background: '#2563eb',
                        boxShadow: '0 2px 6px rgba(37, 99, 235, 0.3)',
                        ...(collapsed
                          ? {
                              position: 'absolute',
                              top: '4px',
                              right: '4px',
                              fontSize: '9px',
                              padding: '1px 5px',
                              minWidth: '15px',
                            }
                          : {}),
                      }}
                    >
                      {pendingCidCount}
                    </span>
                  )}
                </Link>
              );
            })}
          </div>
        ))}

        {/* Seção Financeiro — apenas para usuários autorizados */}
        {acessoFinanceiro && (
          <div className="nav-section" style={{ marginBottom: collapsed ? '10px' : '16px' }}>
            {!collapsed ? (
              <div className="nav-section-label">DIRETORIA & CUSTOS</div>
            ) : (
              <div style={{ height: '1px', background: '#f1f5f9', margin: '8px 6px' }} />
            )}
            {[
              { href: '/financeiro', label: 'Impacto Financeiro', icon: TrendingDown },
              { href: '/financeiro/tarifas', label: 'Tarifas por Unidade', icon: DollarSign },
            ].map((item) => {
              const isActive =
                item.href === '/financeiro' ? pathname === '/financeiro' : pathname.startsWith(item.href);
              const Icon = item.icon;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  title={collapsed ? item.label : undefined}
                  className={`nav-item ${isActive ? 'active' : ''}`}
                  style={{
                    justifyContent: collapsed ? 'center' : 'flex-start',
                    padding: collapsed ? '11px 8px' : '10px 13px',
                  }}
                >
                  <Icon size={18} style={{ minWidth: '18px', color: isActive ? '#ffffff' : '#64748b' }} />
                  {!collapsed && <span className="truncate">{item.label}</span>}
                </Link>
              );
            })}
          </div>
        )}
      </nav>

      {/* Footer com identificação compacta e botão Sair */}
      <div className="sidebar-footer" style={{ padding: collapsed ? '12px 10px' : '14px 14px' }}>
        {!collapsed && (
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '10px',
              padding: '8px 10px',
              marginBottom: '10px',
              borderRadius: '11px',
              background: '#f8fafc',
              border: '1px solid #e2e8f0',
            }}
          >
            <div
              style={{
                width: '30px',
                height: '30px',
                borderRadius: '9px',
                background: 'linear-gradient(135deg, #0f172a 0%, #2563eb 100%)',
                color: '#ffffff',
                fontSize: '11.5px',
                fontWeight: 800,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
              }}
            >
              {userInitials || 'AD'}
            </div>
            <div style={{ minWidth: 0, flex: 1 }}>
              <div
                style={{
                  fontSize: '12.5px',
                  fontWeight: 700,
                  color: '#0f172a',
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                }}
              >
                {userName}
              </div>
              <div style={{ fontSize: '10.5px', color: '#64748b', fontWeight: 600 }}>Sessão ativa</div>
            </div>
          </div>
        )}

        <button
          type="button"
          onClick={() => signOut({ callbackUrl: '/login' })}
          title={collapsed ? 'Encerrar sessão' : undefined}
          style={{
            color: '#dc2626',
            width: '100%',
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            justifyContent: collapsed ? 'center' : 'center',
            padding: '9px 12px',
            borderRadius: '10px',
            background: '#fef2f2',
            border: '1px solid #fee2e2',
            fontWeight: 700,
            fontSize: '12.5px',
            cursor: 'pointer',
            transition: 'all 0.16s ease',
          }}
        >
          <LogOut size={15} style={{ color: '#dc2626', flexShrink: 0 }} />
          {!collapsed && <span>Encerrar Sessão</span>}
        </button>
      </div>
    </aside>
  );
}
