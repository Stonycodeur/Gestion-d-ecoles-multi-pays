import 'package:ecolemanager_mobile/core/api_client.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  tearDown(() => ApiClient.viewAs = null);

  test('view as a person sends X-View-As, as a role X-View-Role', () {
    expect(const ViewAs.user('u-1', 'Ada').headers, {'x-view-as': 'u-1'});
    expect(const ViewAs.role('teacher', 'Enseignant').headers, {'x-view-role': 'teacher'});
  });

  test('cache keys are separated by view so an administrator never reads a copy cached for someone else', () {
    expect(apiCacheKey('/grades'), '/grades');
    ApiClient.viewAs = const ViewAs.user('u-1', 'Ada');
    expect(apiCacheKey('/grades'), 'as-user-u-1:/grades');
    expect(apiCacheKey('/grades', const ViewAs.role('teacher', 'T')), 'as-role-teacher:/grades');
    expect(apiCacheKey('/grades'), isNot(apiCacheKey('/grades', const ViewAs.user('u-2', 'Bao'))));
  });
}
