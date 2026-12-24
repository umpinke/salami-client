#!/bin/bash
# cargo mit sauberem PATH und Speicherdeckel, z. B.: ./bauen.sh test -p salami-core
cd "$(dirname "$0")" || exit 1
exec systemd-run --user --scope -q -p MemoryMax=3G -p CPUWeight=30 env PATH="$HOME/.cargo/bin:/usr/bin:/bin" CC=/usr/bin/cc CARGO_BUILD_JOBS=2 cargo "$@"
