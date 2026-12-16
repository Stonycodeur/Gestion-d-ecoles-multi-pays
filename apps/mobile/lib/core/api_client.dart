import 'dart:typed_data';
import 'dart:convert';
import 'package:http/http.dart' as http;
import 'pinned_client.dart';
import 'json_cache.dart';
import 'models.dart';
import 'offline_queue.dart';

const apiBase = String.fromEnvironment('API_BASE', defaultValue: 'http://10.0.2.2:3000');

class ApiClient {
  final http.Client _c;
  ApiClient([http.Client? c]) : _c = c ?? buildHttpClient();

  /// Called once when the server says the account is disabled/locked or the session was closed by an administrator:
  /// the session notifier signs the user out and returns to the login screen.
  static void Function()? onRevoked;

  void _revokedGuard(http.Response r) {
    if ((r.statusCode == 401 && r.body.contains('session revoked')) || (r.statusCode == 403 && r.body.contains('account locked'))) {
      final cb = onRevoked;
      if (cb != null) Future.microtask(cb);
    }
  }

  /// "View as": an administrator looks at the school as one person (X-View-As, read-only) or, for the root, as a whole role (X-View-Role). Audited by the API.
  static ViewAs? viewAs;

  Map<String, String> _h(String school, String? token) => {
        'content-type': 'application/json',
        'x-tenant': school, // school code typed at login; the API checks it against the token
        if (token != null) 'authorization': 'Bearer $token',
        if (token != null && viewAs != null) ...viewAs!.headers,
      };

  /// Public, unauthenticated GET (the home directory: countries, schools, a school's public site). Never cached with credentials; null when offline or refused.
  Future<dynamic> publicGet(String path) async {
    try {
      final r = await _c.get(Uri.parse('$apiBase$path'), headers: const {'content-type': 'application/json'});
      if (r.statusCode >= 300) return null;
      return jsonDecode(r.body);
    } catch (_) {
      return null;
    }
  }

  /// Public, unauthenticated POST (online enrolment, information request). Returns null on success, otherwise the error text.
  Future<String?> publicPost(String path, Map<String, dynamic> body) async {
    try {
      final r = await _c.post(Uri.parse('$apiBase$path'), headers: const {'content-type': 'application/json'}, body: jsonEncode(body));
      if (r.statusCode >= 300) return r.body;
      return null;
    } catch (e) {
      return '$e';
    }
  }

  /// Sandbox sign-in (real deployments: OIDC + PKCE through Keycloak, configured in Phase 1 live mode).
  Future<String> sandboxLogin(String school, String role) async {
    final r = await _c.post(Uri.parse('$apiBase/auth/sandbox/token'),
        headers: _h(school, null), body: jsonEncode({'sub': 'mobile-$role', 'role': role, 'tenant': school, 'demo': true}));
    if (r.statusCode >= 300) throw Exception('login failed (${r.statusCode})');
    return (jsonDecode(r.body) as Map<String, dynamic>)['access_token'] as String;
  }

  /// GET with offline fallback to the cache. Returns decoded JSON and whether it came from the cache.
  Future<({dynamic data, bool fromCache})> getJson(String school, String token, String path, JsonCache cache) async {
    try {
      final r = await _c.get(Uri.parse('$apiBase$path'), headers: _h(school, token));
      _revokedGuard(r);
    if (r.statusCode >= 300) throw Exception('GET $path failed (${r.statusCode})');
      await cache.put(apiCacheKey(path), r.body);
      return (data: jsonDecode(r.body), fromCache: false);
    } on http.ClientException {
      final c = await cache.get(apiCacheKey(path));
      if (c == null) rethrow;
      return (data: jsonDecode(c), fromCache: true);
    }
  }

  /// Write: sent now, or queued when offline. `priority` > 0 for teacher grade entries.
  Future<bool> post(String school, String token, String path, Map<String, dynamic> body, OfflineQueue queue, {int priority = 0}) async {
    final key = OfflineQueue.newKey();   // same Idempotency-Key for the first attempt and the queued replay
    try {
      final r = await _c.post(Uri.parse('$apiBase$path'), headers: {..._h(school, token), 'idempotency-key': key}, body: jsonEncode(body));
      _revokedGuard(r);
    if (r.statusCode >= 300) throw Exception('POST $path failed (${r.statusCode})');
      return false;
    } on http.ClientException {
      await queue.enqueue('POST', path, body, priority: priority, id: key);
      return true; // queued
    }
  }

  /// Online-only write that returns the decoded body (quizzes: never queued, the server enforces timing).
  Future<dynamic> postOnline(String school, String token, String path, Map<String, dynamic> body, {Map<String, String> extraHeaders = const {}}) async {
    final r = await _c.post(Uri.parse('$apiBase$path'), headers: {..._h(school, token), ...extraHeaders}, body: jsonEncode(body));
    _revokedGuard(r);
    if (r.statusCode >= 300) throw Exception('POST $path failed (${r.statusCode}): ${r.body}');
    return jsonDecode(r.body);
  }

  /// Online PUT returning the decoded body (settings such as notification channels): never queued.
  Future<dynamic> putOnline(String school, String token, String path, Map<String, dynamic> body) async {
    final r = await _c.put(Uri.parse('$apiBase$path'), headers: _h(school, token), body: jsonEncode(body));
    _revokedGuard(r);
    if (r.statusCode >= 300) throw Exception('PUT $path failed (${r.statusCode}): ${r.body}');
    return jsonDecode(r.body);
  }

  /// Online PATCH returning the decoded body (validations, returns): never queued.
  Future<dynamic> patchOnline(String school, String token, String path, Map<String, dynamic> body) async {
    final r = await _c.patch(Uri.parse('$apiBase$path'), headers: _h(school, token), body: jsonEncode(body));
    _revokedGuard(r);
    if (r.statusCode >= 300) throw Exception('PATCH $path failed (${r.statusCode}): ${r.body}');
    return jsonDecode(r.body);
  }

  /// Online DELETE with a JSON body (account deletion): never queued.
  Future<dynamic> deleteOnline(String school, String token, String path, Map<String, dynamic> body) async {
    final req = http.Request('DELETE', Uri.parse('$apiBase$path'))..headers.addAll(_h(school, token))..body = jsonEncode(body);
    final r = await http.Response.fromStream(await _c.send(req));
    _revokedGuard(r);
    if (r.statusCode >= 300) throw Exception('DELETE $path failed (${r.statusCode}): ${r.body}');
    return jsonDecode(r.body);
  }

  /// Online GET returning the decoded JSON object (no cache: used for live values such as the GPS policy).
  Future<Map<String, dynamic>> getRaw(String school, String token, String path) async {
    final r = await _c.get(Uri.parse('$apiBase$path'), headers: _h(school, token));
    _revokedGuard(r);
    if (r.statusCode >= 300) throw Exception('GET $path failed (${r.statusCode})');
    return jsonDecode(r.body) as Map<String, dynamic>;
  }

  /// Online download of a binary resource (lesson attachment); the bearer token cannot be sent by a plain link.
  Future<({Uint8List bytes, String contentType})> getBytes(String school, String token, String path) async {
    final r = await _c.get(Uri.parse('$apiBase$path'), headers: _h(school, token));
    _revokedGuard(r);
    if (r.statusCode >= 300) throw Exception('GET $path failed (${r.statusCode})');
    return (bytes: r.bodyBytes, contentType: r.headers['content-type'] ?? 'application/octet-stream');
  }

  Future<int> replay(String school, String token, QueuedOp op) async {
    final r = await _c.post(Uri.parse('$apiBase${op.path}'), headers: {..._h(school, token), 'idempotency-key': op.id}, body: jsonEncode(op.body));
    _revokedGuard(r);
    return r.statusCode;
  }

  Future<List<ActiveModule>> activeModules(String school, String token) async {
    final r = await _c.get(Uri.parse('$apiBase/modules/active'), headers: _h(school, token));
    _revokedGuard(r);
    if (r.statusCode >= 300) throw Exception('modules failed (${r.statusCode})');
    return (jsonDecode(r.body) as List).map((e) => ActiveModule.fromJson(e as Map<String, dynamic>)).toList();
  }
}

/// The person (or role) an administrator is looking through.
class ViewAs {
  final String id;
  final String label;
  final bool isRole;
  const ViewAs.user(this.id, this.label) : isRole = false;
  const ViewAs.role(this.id, this.label) : isRole = true;
  Map<String, String> get headers => isRole ? {'x-view-role': id} : {'x-view-as': id};
}

/// Cache key of a GET: views as someone else never share (or overwrite) the administrator's own offline copy.
String apiCacheKey(String path, [ViewAs? v]) {
  final a = v ?? ApiClient.viewAs;
  return a == null ? path : 'as-${a.isRole ? 'role' : 'user'}-${a.id}:$path';
}
