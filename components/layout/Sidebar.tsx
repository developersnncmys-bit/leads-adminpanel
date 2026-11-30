'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  LayoutDashboard, PlusCircle, UserPlus, AlertCircle,
  CalendarCheck, UserCheck, Clock, CheckCircle, XCircle,
  Settings, Zap, Briefcase, ClipboardList, FileSearch,
  PanelLeftClose, PanelLeftOpen,
} from 'lucide-react';
import { useAuthUser } from '@/lib/useAuthUser';
import { canUseOperations } from '@/lib/opsConfig';
import { useAddLead } from '@/context/AddLeadContext';

const LEAD_NAV = [
  { href: '/leads/new',       label: 'New Leads',         icon: UserPlus,      key: 'new',       dot: '#3b82f6' },
  { href: '/leads/overdue',   label: 'Overdue',            icon: AlertCircle,   key: 'overdue',   dot: '#9ca3af' },
  { href: '/leads/today',     label: "Today's Follow-up",  icon: CalendarCheck, key: 'today',     dot: '#14b8a6' },
  { href: '/leads/followup',  label: 'Follow-up',          icon: UserCheck,     key: 'followup',  dot: '#f59e0b' },
  { href: '/leads/inprocess', label: 'In Process',         icon: Clock,         key: 'inprocess', dot: '#06b6d4' },
  { href: '/leads/converted', label: 'Converted',          icon: CheckCircle,   key: 'converted', dot: '#10b981' },
  { href: '/leads/dead',      label: 'Dead Leads',               icon: XCircle,       key: 'dead',      dot: '#ef4444' },
];

const ADMIN_NAV = [
  { href: '/settings', label: 'Settings', icon: Settings },
  // { href: '/blogs', label: 'Blogs', icon: BookOpen },
];

// Desktop sidebar. `collapsed` shrinks it to icons only (hover shows the
// name) so the page body gets the extra width.
export default function Sidebar({ collapsed = false, onToggle }: { collapsed?: boolean; onToggle?: () => void }) {
  const pathname = usePathname();
  const { openModal } = useAddLead();
  const user = useAuthUser();
  const initials = user.name.split(' ').map((n) => n[0]).join('').slice(0, 2).toUpperCase();

  const isActive = (href: string) =>
    href === '/' || href === '/operations' ? pathname === href : pathname.startsWith(href);

  return (
    <aside className={`hidden lg:flex flex-col ${collapsed ? 'w-20' : 'w-64'} bg-white h-screen fixed left-0 top-0 z-30 border-r border-gray-100 transition-[width] duration-200`}>

      {/* Brand: blue-tile Zap icon + "Make My Documents" wordmark. */}
      <div className={`flex items-center gap-3 ${collapsed ? 'justify-center px-2' : 'px-5'} h-20 border-b border-gray-100 flex-shrink-0`}>
        <div className="w-10 h-10 bg-blue-600 rounded-xl flex items-center justify-center flex-shrink-0 shadow-sm shadow-blue-200">
          <Zap className="w-5 h-5 text-white" />
        </div>
        {!collapsed && (
          <div className="min-w-0">
            <p className="text-[15px] font-bold text-gray-900 leading-tight">Make My Documents</p>
            <p className="text-[10px] text-gray-400 font-semibold uppercase tracking-widest mt-0.5">CRM</p>
          </div>
        )}
      </div>

      {/* Collapse / expand */}
      <button
        onClick={onToggle}
        title={collapsed ? 'Expand menu' : 'Collapse menu (wider page)'}
        className="absolute -right-3.5 top-[68px] w-7 h-7 rounded-full bg-white border border-gray-200 shadow-sm flex items-center justify-center text-gray-500 hover:text-blue-600 hover:border-blue-300 z-10"
      >
        {collapsed ? <PanelLeftOpen className="w-3.5 h-3.5" /> : <PanelLeftClose className="w-3.5 h-3.5" />}
      </button>

      {/* Nav */}
      <div className={`flex-1 overflow-y-auto py-4 ${collapsed ? 'px-2' : 'px-3'} space-y-0.5`}>

        <NavItem href="/" icon={LayoutDashboard} label="Dashboard" active={isActive('/') && pathname === '/'} collapsed={collapsed} />
        <button
          onClick={openModal}
          title={collapsed ? 'Add Lead' : undefined}
          className={`w-full flex items-center gap-3 ${collapsed ? 'justify-center px-0' : 'px-3'} py-2.5 rounded-xl text-sm font-medium text-gray-700 hover:bg-gray-50 border border-gray-200 hover:border-gray-300 transition-all`}
        >
          <PlusCircle className="w-4 h-4 text-gray-400" />
          {!collapsed && 'Add Lead'}
        </button>

        <SectionLabel collapsed={collapsed}>Pipeline</SectionLabel>
        {LEAD_NAV.map(({ href, label, icon, dot }) => (
          <NavItem
            key={href}
            href={href}
            icon={icon}
            label={label}
            active={isActive(href)}
            dot={dot}
            collapsed={collapsed}
          />
        ))}

        {/* Document Check (everyone), right below Dead Leads */}
        <NavItem href="/operations/document-check" icon={FileSearch} label="Document Check" active={isActive('/operations/document-check')} collapsed={collapsed} />

        {/* Operations: Sales Overview is admin-only; Sales for everyone (team
            members see only the sales they handle). */}
        <SectionLabel collapsed={collapsed}>Operations</SectionLabel>
        {canUseOperations(user.role) && (
          <NavItem href="/operations" icon={Briefcase} label="Sales Overview" active={isActive('/operations')} collapsed={collapsed} />
        )}
        <NavItem href="/operations/cases" icon={ClipboardList} label={canUseOperations(user.role) ? 'Sales' : 'My Sales'} active={isActive('/operations/cases')} collapsed={collapsed} />

        {user.role === 'admin' && (
          <>
            <SectionLabel collapsed={collapsed}>Admin</SectionLabel>
            {ADMIN_NAV.map(({ href, label, icon }) => (
              <NavItem key={href} href={href} icon={icon} label={label} active={isActive(href)} collapsed={collapsed} />
            ))}
          </>
        )}
      </div>

      {/* User */}
      <div className={`${collapsed ? 'px-2' : 'px-3'} py-3 border-t border-gray-100 flex-shrink-0`}>
        <div className={`flex items-center gap-3 ${collapsed ? 'justify-center px-0' : 'px-3'} py-2.5 rounded-xl`} title={collapsed ? `${user.name} (${user.role})` : undefined}>
          <div className="w-8 h-8 bg-blue-600 rounded-full flex items-center justify-center flex-shrink-0">
            <span className="text-white text-xs font-bold">{initials}</span>
          </div>
          {!collapsed && (
            <div className="flex-1 min-w-0">
              <p className="text-sm font-semibold text-gray-900 truncate">{user.name}</p>
              <p className="text-[11px] text-gray-400 capitalize">{user.role}</p>
            </div>
          )}
        </div>
      </div>
    </aside>
  );
}

function SectionLabel({ children, collapsed }: { children: React.ReactNode; collapsed?: boolean }) {
  if (collapsed) return <div className="my-3 mx-2 border-t border-gray-100" />;
  return (
    <div className="pt-4 pb-1.5 px-3">
      <p className="text-[10px] font-bold uppercase tracking-widest text-gray-400">{children}</p>
    </div>
  );
}

function NavItem({
  href, icon: Icon, label, active, badge, dot, highlight, collapsed,
}: {
  href: string;
  icon: React.ElementType;
  label: string;
  active: boolean;
  badge?: number;
  dot?: string;
  highlight?: boolean;
  collapsed?: boolean;
}) {
  return (
    <Link
      href={href}
      title={collapsed ? label : undefined}
      className={`flex items-center gap-3 ${collapsed ? 'justify-center px-0' : 'px-3'} py-2.5 rounded-xl text-sm font-medium transition-all group ${
        active
          ? 'bg-blue-600 text-white shadow-sm shadow-blue-200'
          : highlight
          ? 'text-gray-700 hover:bg-gray-50 border border-gray-200 hover:border-gray-300'
          : 'text-gray-500 hover:bg-gray-50 hover:text-gray-900'
      }`}
    >
      {/* Collapsed: always the icon (a coloured dot alone can't be told apart) */}
      {dot && !active && !collapsed ? (
        <span className="w-2 h-2 rounded-full flex-shrink-0" style={{ backgroundColor: dot }} />
      ) : (
        <Icon
          className={`w-4 h-4 flex-shrink-0 ${active ? 'text-white' : 'text-gray-400 group-hover:text-gray-600'}`}
          style={collapsed && dot && !active ? { color: dot } : undefined}
        />
      )}

      {!collapsed && <span className="flex-1 truncate">{label}</span>}

      {!collapsed && badge !== undefined && badge > 0 && (
        <span className={`text-[11px] font-bold px-1.5 py-0.5 rounded-full min-w-[20px] text-center tabular-nums ${
          active ? 'bg-white/20 text-white' : 'bg-gray-100 text-gray-500'
        }`}>
          {badge}
        </span>
      )}
    </Link>
  );
}
