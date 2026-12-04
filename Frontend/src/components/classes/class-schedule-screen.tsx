import { useRouter, type Href } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { RefreshControl, ScrollView } from 'react-native';

import { MyClassesCard } from '@/components/classes/my-classes-card';
import RoleGuard from '@/components/role-guard';
import { ActionButton, Notice, RoleHeroHeader } from '@/components/ui/academic-ui';
import { Screen, screenStyles } from '@/components/ui/screen';
import { useAppTheme } from '@/context/theme';
import { describeError } from '@/lib/errors';
import { fetchMyClasses, type ClassSession } from '@/lib/classes';

/** The student's full class schedule for the term (specification §19.5), reached from Services. */
function ClassScheduleContent() {
  const { colors } = useAppTheme();
  const router = useRouter();
  const [classes, setClasses] = useState<ClassSession[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setClasses(await fetchMyClasses());
      setError(null);
    } catch (cause) {
      setError(describeError(cause, 'Your classes could not be loaded. Try again shortly.'));
    }
  }, []);

  useEffect(() => { void load().finally(() => setLoading(false)); }, [load]);

  async function onRefresh() {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }

  return (
    <Screen>
      <ScrollView
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.accent} />}
        contentContainerStyle={screenStyles.scroll}>
        <RoleHeroHeader
          title="Class schedule"
          subtitle="Your classes this term and the room each one meets in now. Moved classes are marked."
          right={<ActionButton label="Room changes" variant="secondary" onPress={() => router.navigate('/explore?show=room' as Href)} />}
        />
        {error ? <Notice tone="error" message={error} action={{ label: 'Retry', onPress: () => { void onRefresh(); } }} /> : null}
        {error ? null : <MyClassesCard classes={classes} initialView="all" loading={loading} />}
      </ScrollView>
    </Screen>
  );
}

export default function ClassScheduleScreen() {
  return (
    <RoleGuard allowed={['student']}>
      <ClassScheduleContent />
    </RoleGuard>
  );
}
