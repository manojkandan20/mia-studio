import { Alert, Platform, type AlertButton } from 'react-native';

/**
 * Alert.alert on Android; a browser confirm/prompt on web (react-native-web's Alert does nothing).
 * Buttons with style 'cancel' are the "no" answer.
 */
export function ask(title: string, message: string, buttons: AlertButton[]) {
  if (Platform.OS !== 'web') { Alert.alert(title, message, buttons); return; }
  const choices = buttons.filter((b) => b.style !== 'cancel');
  const cancel = buttons.find((b) => b.style === 'cancel');
  if (choices.length <= 1) {
    if (globalThis.confirm?.(`${title}\n\n${message}`)) choices[0]?.onPress?.();
    else cancel?.onPress?.();
    return;
  }
  const list = choices.map((b, i) => `${i + 1}. ${b.text}`).join('\n');
  const pick = Number(globalThis.prompt?.(`${title}\n\n${message}\n\n${list}`, '1'));
  if (pick >= 1 && pick <= choices.length) choices[pick - 1].onPress?.();
  else cancel?.onPress?.();
}
