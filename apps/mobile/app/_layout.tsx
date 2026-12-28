import '../global.css';
import { Slot, useSegments } from 'expo-router';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { FlowProvider } from '@/components/flow/App';
import { Legacy } from '@/components/flow/Gate';
export default function RootLayout() {
  const parts = useSegments() as string[];
  const legacy =
    parts[0] === '(authenticated)' && ['page1', 'page2'].includes(parts[1]);
  return (
    <SafeAreaProvider>
      <FlowProvider>
        {legacy ? (
          <Legacy>
            <Slot />
          </Legacy>
        ) : (
          <Slot />
        )}
      </FlowProvider>
    </SafeAreaProvider>
  );
}
