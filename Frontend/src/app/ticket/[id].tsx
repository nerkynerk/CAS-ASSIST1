import { useLocalSearchParams } from 'expo-router';

import TicketDetailScreen from '@/components/tickets/ticket-detail-screen';

const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);

export default function TicketDetailRoute() {
  const params = useLocalSearchParams<{ id?: string | string[]; created?: string | string[]; uploadFailed?: string | string[] }>();
  const created = first(params.created);
  const uploadFailed = Number.parseInt(first(params.uploadFailed) ?? '', 10);
  return (
    <TicketDetailScreen
      ticketId={first(params.id)}
      created={created === '1' || created === 'existing' ? created : null}
      uploadFailed={Number.isFinite(uploadFailed) && uploadFailed > 0 ? Math.min(uploadFailed, 10) : 0}
    />
  );
}
