#!/usr/bin/env bash

if [[ "${BASH_SOURCE[0]}" == "$0" ]]; then
  echo "ERROR: source this script instead of executing it:" >&2
  echo "  source $0 <public-ipv4>" >&2
  exit 2
fi

ip="${1:-${V4_TEST_VPS_IP:-}}"
if [[ ! "$ip" =~ ^([0-9]{1,3}\.){3}[0-9]{1,3}$ ]]; then
  echo "ERROR: a public IPv4 address is required." >&2
  return 2
fi

IFS=. read -r a b c d <<<"$ip"
for octet in "$a" "$b" "$c" "$d"; do
  (( octet >= 0 && octet <= 255 )) || { echo "ERROR: invalid IPv4 address." >&2; return 2; }
done

export V4_TEST_VPS_IP="$ip"
export V4_TEST_API_DOMAIN="api-v4.${ip}.nip.io"
export V4_TEST_ADMIN_DOMAIN="admin-v4.${ip}.nip.io"
export V4_TEST_PATIENT_DOMAIN="patient-v4.${ip}.nip.io"
export V4_TEST_DOCTOR_DOMAIN="doctor-v4.${ip}.nip.io"
export V4_TEST_PROVIDER_DOMAIN="provider-v4.${ip}.nip.io"
export V4_TEST_TRANSPORT_PROVIDER_DOMAIN="transportprovider-v4.${ip}.nip.io"
export V4_CAREPOINT_API_PUBLIC_BASE="https://${V4_TEST_API_DOMAIN}/api/v1"

printf 'CarePoint V4 domains loaded:\n'
printf '  API:                %s\n' "$V4_TEST_API_DOMAIN"
printf '  Admin:              %s\n' "$V4_TEST_ADMIN_DOMAIN"
printf '  Patient:            %s\n' "$V4_TEST_PATIENT_DOMAIN"
printf '  Doctor:             %s\n' "$V4_TEST_DOCTOR_DOMAIN"
printf '  Provider:           %s\n' "$V4_TEST_PROVIDER_DOMAIN"
printf '  Transport Provider: %s\n' "$V4_TEST_TRANSPORT_PROVIDER_DOMAIN"
