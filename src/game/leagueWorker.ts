/*
 * Copyright (c) 2026 Christopher Guindon
 *
 * This program and the accompanying materials are made available
 * under the terms of the Eclipse Public License 2.0,
 * which is available at https://www.eclipse.org/legal/epl-2.0/.
 *
 * SPDX-License-Identifier: EPL-2.0
 */

import { simulate, type Season } from './league';
self.onmessage = (event: MessageEvent<{ season: Season; mode: 'sim' | 'holiday' }>) => {
  self.postMessage(simulate(event.data.season, event.data.mode));
};
