/// Selects the next non-terminal appointment by its actual instant.
///
/// Appointment timestamps can include UTC or arbitrary valid ISO-8601
/// offsets. Comparing their original strings can give the wrong order.
/// This function reads the provided rows without mutating their order.
Map<String, dynamic>? selectNextUpcomingAppointment(
  Iterable<Map<String, dynamic>> appointments, {
  DateTime? now,
}) {
  final referenceTime = now ?? DateTime.now();
  Map<String, dynamic>? next;
  DateTime? nextStart;

  for (final appointment in appointments) {
    final status = appointment['status']?.toString().trim().toUpperCase() ?? '';
    if (const {'CANCELLED', 'COMPLETED', 'NO_SHOW'}.contains(status)) {
      continue;
    }

    final startsAt =
        DateTime.tryParse(appointment['startsAt']?.toString() ?? '');
    if (startsAt == null || startsAt.isBefore(referenceTime)) {
      continue;
    }

    if (nextStart == null || startsAt.isBefore(nextStart)) {
      next = appointment;
      nextStart = startsAt;
    }
  }

  return next;
}
