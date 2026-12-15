import { Tabs } from 'expo-router';
import { useFlow } from '@/components/flow/App';
import { ZenTabs } from '@/components/flow/Tabs';
export default function TabsLayout() {
  const { c } = useFlow();
  return (
    <Tabs
      initialRouteName="today"
      screenOptions={{
        headerShown: false,
        sceneStyle: { backgroundColor: c.ground },
        animation: 'none',
      }}
      tabBar={({ navigation, state }) => (
        <ZenTabs
          current={state.routes[state.index]?.name}
          navigate={(key) => navigation.navigate(key)}
        />
      )}
    >
      {['today', 'tasks', 'coach', 'notes'].map((name) => (
        <Tabs.Screen key={name} name={name} />
      ))}
    </Tabs>
  );
}
