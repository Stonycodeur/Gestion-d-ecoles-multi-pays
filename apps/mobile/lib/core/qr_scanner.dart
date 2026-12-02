import 'package:flutter/material.dart';
import 'package:mobile_scanner/mobile_scanner.dart';

/// Normalises what a QR code contains: trimmed, never empty, bounded (the API validates it again).
String? cleanScan(String? raw) {
  final v = raw?.trim();
  if (v == null || v.isEmpty || v.length > 500) return null;
  return v;
}

/// Opens the camera and returns the first QR code read, or null when the user goes back or refuses the camera.
Future<String?> scanQr(BuildContext context, {required String title, required String hint}) {
  return Navigator.of(context).push<String>(MaterialPageRoute(fullscreenDialog: true, builder: (_) => QrScannerScreen(title: title, hint: hint)));
}

class QrScannerScreen extends StatefulWidget {
  const QrScannerScreen({super.key, required this.title, required this.hint});
  final String title;
  final String hint;
  @override
  State<QrScannerScreen> createState() => _QrScannerState();
}

class _QrScannerState extends State<QrScannerScreen> {
  final MobileScannerController _controller = MobileScannerController(formats: const [BarcodeFormat.qrCode], detectionSpeed: DetectionSpeed.noDuplicates);
  bool _done = false;

  @override
  void dispose() { _controller.dispose(); super.dispose(); }

  void _onDetect(BarcodeCapture capture) {
    if (_done) return;
    for (final b in capture.barcodes) {
      final v = cleanScan(b.rawValue);
      if (v != null) { _done = true; Navigator.of(context).pop(v); return; }
    }
  }

  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(title: Text(widget.title), actions: [
          IconButton(tooltip: 'Flash', icon: const Icon(Icons.flashlight_on_outlined), onPressed: () => _controller.toggleTorch()),
        ]),
        body: Stack(children: [
          MobileScanner(
            controller: _controller,
            onDetect: _onDetect,
            errorBuilder: (context, error, child) => Center(child: Padding(padding: const EdgeInsets.all(24), child: Text(
              '${widget.hint}\n(${error.errorCode.name})', textAlign: TextAlign.center, semanticsLabel: widget.hint))),
          ),
          Align(alignment: Alignment.bottomCenter, child: Container(
            width: double.infinity, color: Colors.black54, padding: const EdgeInsets.all(16),
            child: Text(widget.hint, textAlign: TextAlign.center, style: const TextStyle(color: Colors.white)),
          )),
        ]),
      );
}
