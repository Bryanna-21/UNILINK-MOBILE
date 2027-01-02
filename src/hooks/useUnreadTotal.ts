import { useEffect, useState } from 'react';
import { api } from '../api/client';
import { useRealtimeStore } from '../store/realtimeStore';

// Unread messages across all chats, leaving out muted chats and message requests.
export function useUnreadTotal(): number {
  const [total, setTotal] = useState(0);
  const tick = useRealtimeStore((s) => s.messageTick);
  useEffect(() => {
    let live = true;
    const load = () =>
      api
        .get('/messages')
        .then((res) => {
          const list: any[] = res.data?.data ?? [];
          if (live) setTotal(list.filter((c) => !c.isRequest && !c.isMuted).reduce((n, c) => n + (c.unreadCount || 0), 0));
        })
        .catch(() => {});
    load();
    const timer = setInterval(load, 20000);
    return () => {
      live = false;
      clearInterval(timer);
    };
  }, [tick]);
  return total;
}
