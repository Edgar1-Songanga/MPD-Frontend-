#!/bin/sh
set -eu

: "${RABBITMQ_DEFAULT_USER:?RABBITMQ_USER is required}"
: "${RABBITMQ_DEFAULT_PASS:?RABBITMQ_PASSWORD is required}"

exec /usr/local/bin/docker-entrypoint.sh rabbitmq-server
