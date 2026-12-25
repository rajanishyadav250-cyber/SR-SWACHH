import React, { useEffect, useRef, useState } from 'react';
import { Bell, Check, CheckCheck, ShieldAlert, Sparkles } from 'lucide-react';
import type { CampusNotification } from '../types.ts';
import {
  markAllNotificationsRead,
  markNotificationRead,
} from '../services/firestoreService.ts';

interface NotificationBellProps {
  title: string;
  notifications: CampusNotification[];
  onSelectNotification: (notif: CampusNotification) => void;
  emptyText?: string;
}

function formatNotifTime(ts?: { toDate?: () => Date } | null): string {
  if (!ts?.toDate) return 'Just now';
  return ts.toDate().toLocaleString([], {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export const NotificationBell: React.FC<NotificationBellProps> = ({
  title,
  notifications,
  onSelectNotification,
  emptyText = 'No notifications yet.',
}) => {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const unreadCount = notifications.filter((n) => !n.read).length;

  useEffect(() => {
    function handleOutsideClick(e: MouseEvent) {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        setOpen(false);
      }
    }
    if (open) {
      document.addEventListener('mousedown', handleOutsideClick);
    }
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, [open]);

  return (
    <div className="relative" ref={containerRef}>
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-label={title}
        className="relative min-h-[44px] min-w-[44px] sm:min-h-[36px] sm:min-w-[36px] inline-flex items-center justify-center text-slate-600 dark:text-slate-200 hover:text-slate-900 dark:hover:text-white bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 border border-slate-200/80 dark:border-slate-700 rounded-lg transition-colors"
      >
        <Bell className="w-4 h-4" />
        {unreadCount > 0 && (
          <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-rose-600 text-white text-[10px] font-bold font-mono flex items-center justify-center">
            {unreadCount > 9 ? '9+' : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div className="fixed sm:absolute left-4 right-4 sm:left-auto sm:right-0 top-16 sm:top-auto sm:mt-2 sm:w-96 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-xl z-50 overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 bg-slate-50 dark:bg-slate-950/60">
            <div>
              <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">{title}</div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                {unreadCount} unread
              </div>
            </div>
            {unreadCount > 0 && notifications.some((n) => !n.id.startsWith('student-check-')) && (
              <button
                type="button"
                onClick={() =>
                  void markAllNotificationsRead(
                    notifications.filter((n) => !n.id.startsWith('student-check-'))
                  )
                }
                className="inline-flex items-center gap-1 py-1 px-2 text-[11px] font-medium text-emerald-700 dark:text-emerald-400 hover:text-emerald-800 dark:hover:text-emerald-300 whitespace-nowrap"
              >
                <CheckCheck className="w-3.5 h-3.5" />
                Mark all read
              </button>
            )}
          </div>

          <div className="max-h-80 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
            {notifications.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-500 dark:text-slate-400">
                {emptyText}
              </div>
            ) : (
              notifications.slice(0, 15).map((n) => (
                <div
                  key={n.id}
                  onClick={() => {
                    if (!n.read && !n.id.startsWith('student-check-')) {
                      void markNotificationRead(n.id);
                    }
                    setOpen(false);
                    onSelectNotification(n);
                  }}
                  className={`px-4 py-3 cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/70 transition-colors space-y-1 ${
                    !n.read ? 'bg-amber-50/40 dark:bg-amber-950/25' : ''
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-1.5 min-w-0">
                      {n.type === 'uncleaned_escalation' ? (
                        <ShieldAlert className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400 shrink-0" />
                      ) : (
                        <Sparkles className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400 shrink-0" />
                      )}
                      <span className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                        {n.title}
                      </span>
                    </div>
                    {!n.read ? (
                      <span className="w-2 h-2 rounded-full bg-rose-600 shrink-0 mt-1" />
                    ) : (
                      <Check className="w-3 h-3 text-slate-400 dark:text-slate-500 shrink-0 mt-0.5" />
                    )}
                  </div>
                  <p className="text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed">
                    {n.message}
                  </p>
                  <div className="flex items-center justify-between text-[10px] text-slate-400 dark:text-slate-500 pt-0.5">
                    <span className="truncate">{n.zone}</span>
                    <span className="font-mono shrink-0">
                      {formatNotifTime(n.createdAt)}
                    </span>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
};
