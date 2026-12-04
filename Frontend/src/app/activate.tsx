import { Redirect } from 'expo-router';

/**
 * Invitation links land here. The root gate shows the activation screen when
 * the link carries a token; afterwards this address simply opens Home.
 */
export default function ActivateRoute() {
  return <Redirect href="/" />;
}
