// The ZATCA e-invoice QR: payload and modules from the web's zatcaQr, drawn with SVG.
import { View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { qrPath } from '../../../web/src/utils/zatcaQr';

export function Qr({ payload, label, size = 176 }: { payload: string; label: string; size?: number }) {
  const qr = qrPath(payload);
  // Always black on white so a scanner can read it in either theme.
  return (
    <View accessibilityLabel={label} accessibilityRole="image" style={{ backgroundColor: '#ffffff', padding: 8, borderRadius: 8 }}>
      <Svg width={size} height={size} viewBox={`0 0 ${qr.size} ${qr.size}`}>
        <Path d={qr.d} fill="#000000" />
      </Svg>
    </View>
  );
}
