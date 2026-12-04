import { Redirect } from 'expo-router';

/**
 * Password reset links land here. The root gate shows the reset form while the
 * recovery session is active; afterwards this address simply opens Home.
 */
export default function ResetPasswordRoute() {
  return <Redirect href="/" />;
}
