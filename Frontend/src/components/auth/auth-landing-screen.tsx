import { Pressable, StyleSheet, Text, useWindowDimensions, View, type PressableStateCallbackType } from 'react-native';

import { AcademicIcon, INTERACTIVE_TRANSITION, Notice, SurfaceCard, heading, material, type AcademicIconName } from '@/components/ui/academic-ui';
import { Fonts, Layout, Radius, Spacing, TypeScale } from '@/constants/theme';
import { useAppTheme } from '@/context/theme';
import { useAuth, type LoginCategory } from '@/context/auth';
import { STATUS_LABEL, TICKET_STATUSES, type TicketStatus } from '@/lib/tickets';

import { TrustNote } from './auth-frame';

interface Props {
  onSelectCategory: (category: LoginCategory) => void;
}

const ROLE_OPTIONS = [
  {
    category: 'student' as const,
    title: 'I am a CAS student',
    description: 'Request advising, track your requests, see room changes for your classes and read official notices.',
    cta: 'Continue as student',
    icon: { ios: 'graduationcap.fill', android: 'school', web: 'school' } as AcademicIconName,
    primary: true,
  },
  {
    category: 'institutional' as const,
    title: 'I work at CAS',
    description: 'Faculty, office staff and administrators. Process requests, publish notices and manage your classes.',
    cta: 'Continue as staff',
    icon: { ios: 'person.3.fill', android: 'groups', web: 'groups' } as AcademicIconName,
    primary: false,
  },
];

/** The four research-defined stages, in the student's words. */
const STEP_TEXT: Record<TicketStatus, string> = {
  submitted: 'You send your concern from your phone.',
  under_evaluation: 'A CAS staff member reviews it.',
  action_required: 'Staff ask you for anything missing.',
  resolved: 'An authorized staff member completes it.',
};

/** Role choice. The card is the single bordered surface; the pill inside is its visible action. */
function RoleOptionCard({ title, description, cta, icon, primary, onPress }: (typeof ROLE_OPTIONS)[number] & { onPress: () => void }) {
  const { colors } = useAppTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      style={(state: PressableStateCallbackType & { hovered?: boolean }) => [
        styles.roleCard,
        material(colors, 'pane'),
        INTERACTIVE_TRANSITION,
        state.hovered && { borderColor: colors.borderStrong },
        state.pressed && styles.pressed,
      ]}>
      {(state: PressableStateCallbackType & { hovered?: boolean }) => {
        const fill = primary
          ? { backgroundColor: state.hovered ? colors.primaryPressed : colors.primary, borderColor: colors.primary }
          : { backgroundColor: state.hovered ? colors.surfaceMuted : colors.surface, borderColor: colors.borderStrong };
        const label = primary ? colors.onPrimary : colors.navy;
        return (
          <>
            <View style={styles.roleHead}>
              <AcademicIcon name={icon} size={24} color={colors.accent} />
              <Text style={[styles.roleTitle, { color: colors.navy }]}>{title}</Text>
            </View>
            <Text style={[styles.roleDescription, { color: colors.textSecondary }]}>{description}</Text>
            <View style={[styles.roleCta, INTERACTIVE_TRANSITION, fill]}>
              <Text style={[styles.roleCtaText, { color: label }]}>{cta}</Text>
              <View style={[INTERACTIVE_TRANSITION, state.hovered && styles.ctaArrowHovered]}>
                <AcademicIcon name={{ ios: 'arrow.right', android: 'arrow_forward', web: 'arrow_forward' }} size={17} color={label} />
              </View>
            </View>
          </>
        );
      }}
    </Pressable>
  );
}

/** The four request stages as a numbered sequence (phones; the desktop panel carries the brand instead). */
function RequestSteps() {
  const { colors } = useAppTheme();
  return (
    <SurfaceCard style={styles.stepsCard}>
      <Text {...heading(2)} style={[styles.stepsTitle, { color: colors.navy }]}>How every advising request moves</Text>
      <View role="list">
        {TICKET_STATUSES.map((status, index) => {
          const last = index === TICKET_STATUSES.length - 1;
          return (
            <View key={status} role="listitem" style={styles.step}>
              <View style={styles.stepMarker}>
                <View style={[styles.stepDot, { borderColor: colors.accent, backgroundColor: last ? colors.accent : 'transparent' }]}>
                  <Text style={[styles.stepNumber, { color: last ? colors.card : colors.accent }]}>{index + 1}</Text>
                </View>
                {!last ? <View style={[styles.stepLine, { backgroundColor: colors.border }]} /> : null}
              </View>
              <View style={[styles.stepCopy, !last && styles.stepCopySpaced]}>
                <Text style={[styles.stepLabel, { color: colors.navy }]}>{STATUS_LABEL[status]}</Text>
                <Text style={[styles.stepText, { color: colors.textSecondary }]}>{STEP_TEXT[status]}</Text>
              </View>
            </View>
          );
        })}
      </View>
      <Text style={[styles.stepText, { color: colors.textSecondary }]}>Decisions are made by authorized CAS staff, never by AI.</Text>
    </SurfaceCard>
  );
}

export default function AuthLandingScreen({ onSelectCategory }: Props) {
  const { colors } = useAppTheme();
  const { profileError } = useAuth();
  const { width } = useWindowDimensions();
  const wide = width >= Layout.wideBreakpoint;
  const medium = width >= Layout.compactBreakpoint;

  return (
    <View style={[styles.content, wide && styles.contentWide]}>
      <View style={styles.heroCopy}>
        <Text {...heading(1)} style={[styles.headline, medium && styles.headlineWide, { color: colors.navy }]}>
          {medium ? 'Skip the line at\nthe CAS office.' : 'Skip the line at the CAS office.'}
        </Text>
        <Text style={[styles.lead, medium && styles.leadWide, { color: colors.textSecondary }]}>
          Submit advising concerns from your phone, see where each one stands, get room changes for your own classes and read
          official CAS notices in one place.
        </Text>
      </View>

      {profileError ? <Notice tone="warning" message={profileError} /> : null}

      <View style={styles.choice}>
        <Text {...heading(2)} style={[styles.choiceLabel, { color: colors.text }]}>Choose how you sign in</Text>
        <View style={[styles.roleGrid, medium && styles.roleGridWide]}>
          {ROLE_OPTIONS.map(option => (
            <RoleOptionCard key={option.category} {...option} onPress={() => onSelectCategory(option.category)} />
          ))}
        </View>
      </View>

      {!wide ? (
        <>
          <RequestSteps />
          <View style={[styles.mobileTrust, { borderTopColor: colors.borderStrong }]}>
            <TrustNote onDark={false} />
          </View>
        </>
      ) : null}
    </View>
  );
}

// Scale: headline 34/56 (brand name 44 on the ink panel) > card titles 20 > lead 16/18 > body 15 > notes 13-14.
const styles = StyleSheet.create({
  content: { gap: Spacing.four },
  contentWide: { gap: 40 },
  heroCopy: { gap: Spacing.three },
  headline: { fontFamily: Fonts.display, fontSize: TypeScale.display, lineHeight: 40, fontWeight: '600', letterSpacing: -1 },
  headlineWide: { fontSize: 56, lineHeight: 60, letterSpacing: -1.8 },
  lead: { fontFamily: Fonts.sans, fontSize: TypeScale.control, lineHeight: 25, maxWidth: 560 },
  leadWide: { fontSize: TypeScale.section, lineHeight: 28 },
  choice: { gap: Spacing.three },
  choiceLabel: { fontFamily: Fonts.sans, fontSize: TypeScale.control, lineHeight: 22, fontWeight: '600' },
  roleGrid: { gap: Spacing.three },
  roleGridWide: { flexDirection: 'row', alignItems: 'stretch' },
  roleCard: { flex: 1, minWidth: 0, borderRadius: Radius.card, borderCurve: 'continuous', borderWidth: 1, padding: Spacing.four, gap: Spacing.three },
  roleHead: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  roleTitle: { flex: 1, minWidth: 0, fontFamily: Fonts.display, fontSize: TypeScale.lead, lineHeight: 26, fontWeight: '600', letterSpacing: -0.3 },
  roleDescription: { flexGrow: 1, fontFamily: Fonts.sans, fontSize: TypeScale.body, lineHeight: 23 },
  roleCta: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 48, borderRadius: Radius.pill, borderWidth: 1, paddingHorizontal: 20 },
  roleCtaText: { fontFamily: Fonts.sans, fontSize: TypeScale.control, lineHeight: 22, fontWeight: '600' },
  ctaArrowHovered: { transform: [{ translateX: 3 }] },
  pressed: { transform: [{ scale: 0.985 }] },
  stepsCard: { gap: Spacing.three, padding: Spacing.four },
  stepsTitle: { fontFamily: Fonts.sans, fontSize: TypeScale.control, lineHeight: 22, fontWeight: '600' },
  step: { flexDirection: 'row', gap: 14 },
  stepMarker: { alignItems: 'center', width: 26 },
  stepDot: { width: 26, height: 26, borderRadius: 13, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  stepNumber: { fontFamily: Fonts.sans, fontSize: TypeScale.caption, fontWeight: '700', fontVariant: ['tabular-nums'] },
  stepLine: { width: 1.5, flex: 1, marginVertical: 4 },
  stepCopy: { flex: 1, minWidth: 0, gap: 2, paddingTop: 3 },
  stepCopySpaced: { paddingBottom: 18 },
  stepLabel: { fontFamily: Fonts.sans, fontSize: TypeScale.body, lineHeight: 21, fontWeight: '600' },
  stepText: { fontFamily: Fonts.sans, fontSize: TypeScale.small, lineHeight: 20 },
  mobileTrust: { paddingTop: Spacing.three, borderTopWidth: 1 },
});
