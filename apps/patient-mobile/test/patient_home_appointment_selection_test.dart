import 'package:carepoint_patient/patient_home_appointment_selection.dart';
import 'package:flutter_test/flutter_test.dart';

Map<String, dynamic> visit(
  String id,
  String startsAt, {
  String status = 'CONFIRMED',
}) =>
    {'id': id, 'startsAt': startsAt, 'status': status};

void main() {
  final reference = DateTime.utc(2031, 4, 10, 6);

  test('chooses earliest real instant across mixed UTC offsets', () {
    final rows = [
      visit('later-lexically-first', '2031-04-10T08:30:00Z'),
      visit('earlier-lexically-last', '2031-04-10T10:00:00+03:00'),
    ];
    expect(
      selectNextUpcomingAppointment(rows, now: reference)?['id'],
      'earlier-lexically-last',
    );
    expect(rows.first['id'], 'later-lexically-first',
        reason: 'the selector does not modify caller-owned lists');
  });

  test('cross-midnight offsets sort by instant, not local date text', () {
    final rows = [
      visit('late', '2031-04-10T22:00:00Z'),
      visit('early', '2031-04-11T00:20:00+14:00'),
    ];
    expect(
      selectNextUpcomingAppointment(rows, now: reference)?['id'],
      'early',
    );
  });

  test('ignores terminal, past and unparsable appointments', () {
    final rows = [
      visit('cancelled', '2031-04-10T08:00:00Z', status: ' cancelled '),
      visit('completed', '2031-04-10T08:00:00Z', status: 'COMPLETED'),
      visit('no-show', '2031-04-10T08:00:00Z', status: 'no_show'),
      visit('past', '2031-04-10T05:59:59Z'),
      visit('invalid', 'not-a-timestamp'),
      visit('valid', '2031-04-10T07:00:00Z'),
    ];
    expect(
      selectNextUpcomingAppointment(rows, now: reference)?['id'],
      'valid',
    );
  });

  test('exactly current instant is a valid upcoming appointment', () {
    expect(
      selectNextUpcomingAppointment(
        [visit('now', '2031-04-10T06:00:00Z')],
        now: reference,
      )?['id'],
      'now',
    );
  });

  test('stable tie: returns the first appointment at the same instant', () {
    final rows = [
      visit('first', '2031-04-10T09:00:00+03:00'),
      visit('second', '2031-04-10T06:00:00Z'),
    ];
    expect(
      selectNextUpcomingAppointment(rows, now: reference)?['id'],
      'first',
    );
  });

  test('empty or entirely invalid appointment lists produce no reminder', () {
    expect(selectNextUpcomingAppointment([], now: reference), isNull);
    expect(
      selectNextUpcomingAppointment(
        [visit('past', '2031-04-09T06:00:00Z')],
        now: reference,
      ),
      isNull,
    );
  });

  test('supports future appointments with negative UTC offsets', () {
    final rows = [
      visit('later', '2031-04-10T08:00:00Z'),
      visit('earlier', '2031-04-10T00:30:00-06:00'),
    ];
    expect(
      selectNextUpcomingAppointment(rows, now: reference)?['id'],
      'earlier',
    );
  });
}
