import type { ReactNode } from 'react';
import { StyleSheet } from 'react-native';

import { EmptyState } from '@/components/ui/academic-ui';
import { Screen } from '@/components/ui/screen';
import { Spacing } from '@/constants/theme';
import { type UserProfile, useAuth } from '@/context/auth';

type Role = UserProfile['role'];

export default function RoleGuard({
  allowed,
  requireActive = false,
  children,
}: {
  allowed: readonly Role[];
  requireActive?: boolean;
  children: ReactNode;
}) {
  const { profile } = useAuth();

  if (!profile || !allowed.includes(profile.role) || (requireActive && !profile.hasActiveCasAccess)) {
    return (
      <Screen style={styles.container}>
        <EmptyState
          title="Access restricted"
          message={profile?.state === 'archived_read_only'
            ? 'This CAS account is read-only. Previous authorized records remain available.'
            : 'Your CAS Assist account does not have access to this section.'}
          icon={{ ios: 'lock.fill', android: 'lock', web: 'lock' }}
        />
      </Screen>
    );
  }

  return children;
}

const styles = StyleSheet.create({
  container: { justifyContent: 'center', padding: Spacing.four },
});
