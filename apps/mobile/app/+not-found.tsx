import { useFlow } from '@/components/flow/App';
import { Go, Page } from '@/components/flow/UI';
export default function NotFound() {
  const { t, gate } = useFlow();
  return (
    <Page publicPage title={t('Page unavailable', 'הדף לא זמין')}>
      <Go
        href={gate === 'ready' ? '/today' : '/sign-in'}
        label={t('Return home', 'חזרה הביתה')}
      />
    </Page>
  );
}
