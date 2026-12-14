// Network request rules run in the page's MAIN world.
(() => {
  if (window.__qNetInterceptorInstalled) return;
  window.__qNetInterceptorInstalled = true;
  window.__qNetLog = window.__qNetLog || [];

  function matchLegacyRule(url, rule) {
    try {
      switch (rule.matchType) {
        case 'contains': return url.includes(rule.pattern);
        case 'exact': return url === rule.pattern;
        case 'regex': return new RegExp(rule.pattern).test(url);
        case 'path': {
          const currentPath = new URL(url, location.href).pathname;
          const patternPath = rule.pattern.startsWith('http') ? new URL(rule.pattern).pathname : rule.pattern;
          return currentPath === patternPath;
        }
        default: return url.includes(rule.pattern);
      }
    } catch (error) {
      console.warn('[QAKit] Could not match legacy network rule:', error.message);
      return false;
    }
  }

  function matchUnifiedRule(url, rule) {
    const source = rule.source || {};
    const pattern = String(source.urlPattern || '*');
    let absoluteUrl;
    try { absoluteUrl = new URL(String(url), location.href).href; } catch { absoluteUrl = String(url); }
    try {
      if (source.matchType === 'contains') return absoluteUrl.includes(pattern);
      if (source.matchType === 'exact') return absoluteUrl === pattern;
      if (source.matchType === 'regex') return new RegExp(pattern).test(absoluteUrl);
      const escaped = pattern.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*');
      return new RegExp('^' + escaped + '$').test(absoluteUrl);
    } catch (error) {
      console.warn('[QAKit] Could not match unified network rule:', error.message);
      return false;
    }
  }

  function unifiedRulesFor(url, type) {
    return (window.__qUnifiedNetworkRules || [])
      .filter(rule => rule.type === type && matchUnifiedRule(url, rule))
      .sort((a, b) => (a.priority || 100) - (b.priority || 100));
  }

  function findMock(url) {
    const unified = unifiedRulesFor(url, 'mock-response')[0];
    if (unified) {
      return {
        id: unified.id,
        name: unified.name,
        ruleType: 'mock-response',
        matchType: unified.source?.matchType || 'wildcard',
        pattern: unified.source?.urlPattern || '*',
        responseStatus: unified.action?.responseStatus || 200,
        responseBody: unified.action?.responseBody ?? '{}',
        contentType: unified.action?.contentType || 'application/json',
      };
    }
    const legacy = (window.__qNetRules || []).find(rule => rule.active && matchLegacyRule(url, rule));
    return legacy ? {
      id: legacy.id,
      name: legacy.name,
      ruleType: 'mock-response',
      matchType: legacy.matchType || 'contains',
      pattern: legacy.pattern || '*',
      responseStatus: legacy.responseStatus || 200,
      responseBody: legacy.responseBody ?? '{}',
      contentType: legacy.contentType || 'application/json',
    } : null;
  }

  function findLocalResponse(url) {
    const rule = unifiedRulesFor(url, 'modify-api-response').find(candidate => candidate.action?.serveLocally);
    if (!rule) return null;
    return {
      id: rule.id,
      name: rule.name,
      ruleType: 'modify-api-response',
      matchType: rule.source?.matchType || 'wildcard',
      pattern: rule.source?.urlPattern || '*',
      responseStatus: Number(rule.action?.responseStatus) || 200,
      responseBody: rule.action?.responseBody ?? '',
      contentType: rule.action?.contentType || 'application/json',
    };
  }

  function previewPayload(value, maxLen = 4000) {
    if (value == null) return null;
    const text = typeof value === 'string' ? value : asText(value);
    if (text.length <= maxLen) return text;
    return text.slice(0, maxLen) + '\n… (truncated, ' + text.length + ' chars total)';
  }

  function logIt(url, rule, status, extra = {}) {
    const entry = {
      url,
      ruleId: String(rule?.id || ''),
      ruleName: rule?.name || 'Network Rule',
      ruleType: extra.ruleType || rule?.ruleType || rule?.type || 'mock-response',
      engine: 'page-interceptor',
      method: String(extra.method || 'GET').toUpperCase(),
      transport: extra.transport || 'fetch',
      status: status ?? null,
      outcome: extra.outcome || 'mocked',
      summary: extra.summary || '',
      details: {
        matchType: rule?.matchType || rule?.source?.matchType || '',
        pattern: rule?.pattern || rule?.source?.urlPattern || '',
        ...(extra.details || {}),
      },
      timestamp: new Date().toISOString(),
    };
    window.__qNetLog.unshift(entry);
    if (window.__qNetLog.length > 100) window.__qNetLog.pop();
    window.dispatchEvent(new CustomEvent('__qNetIntercepted', { detail: entry }));
  }

  function asText(value) {
    return typeof value === 'string' ? value : JSON.stringify(value);
  }

  function modifiedRequest(input, init, method, rules) {
    const rule = rules.find(candidate =>
      ['POST', 'PUT', 'PATCH'].includes(method.toUpperCase()) &&
      candidate.type === 'modify-request-body' &&
      matchUnifiedRule(typeof input === 'string' ? input : input.url, candidate)
    );
    if (!rule) return { input, init, matchedRule: null, body: null };
    const body = String(rule.action?.body ?? '');
    if (input instanceof Request) return { input: new Request(input, { ...init, body }), init: undefined, matchedRule: rule, body };
    return { input, init: { ...(init || {}), body }, matchedRule: rule, body };
  }

  function delayRulesFor(url) {
    return unifiedRulesFor(url, 'delay-request').filter(r => Math.max(0, Number(r.action?.delayMs) || 0) > 0);
  }

  function delayFor(url) {
    return Math.min(5000, delayRulesFor(url)
      .reduce((total, rule) => total + Math.max(0, Number(rule.action?.delayMs) || 0), 0));
  }

  function applyResponseText(text, rules) {
    let result = text;
    let status;
    let contentType;
    for (const rule of rules) {
      result = asText(rule.action?.responseBody ?? '');
      const candidateStatus = Number(rule.action?.responseStatus);
      if (Number.isInteger(candidateStatus) && candidateStatus >= 200 && candidateStatus <= 599) {
        status = candidateStatus;
      }
      if (rule.action?.contentType) contentType = String(rule.action.contentType);
    }
    return { text: result, status, contentType };
  }

  const originalFetch = window.fetch;
  window.fetch = async function(input, init) {
    const rawUrl = typeof input === 'string' ? input : (input?.url || String(input));
    let url = rawUrl;
    try { url = new URL(rawUrl, location.href).href; } catch {}
    const method = String(init?.method || (input instanceof Request ? input.method : 'GET')).toUpperCase();
    const mock = findMock(url) || findLocalResponse(url);
    if (mock) {
      const status = mock.responseStatus || 200;
      const body = [204, 205, 304].includes(status) ? null : asText(mock.responseBody);
      logIt(url, mock, status, {
        method,
        transport: 'fetch',
        outcome: mock.ruleType === 'modify-api-response' ? 'modified' : 'mocked',
        summary: (mock.ruleType === 'modify-api-response' ? 'Served local response ' : 'Mocked ') + status + (body ? ' (' + body.length + ' chars)' : ''),
        details: { after: previewPayload(body), contentType: mock.contentType || 'application/json' },
      });
      return new Response(body, {
        status,
        headers: { 'Content-Type': mock.contentType || 'application/json', 'X-Mocked-By': 'QAKit' },
      });
    }

    const request = modifiedRequest(input, init, method, window.__qUnifiedNetworkRules || []);
    if (request.matchedRule) {
      logIt(url, request.matchedRule, null, {
        method,
        transport: 'fetch',
        outcome: 'modified',
        summary: 'Overrode request body (' + (request.body || '').length + ' chars)',
        details: {
          before: typeof init?.body === 'string' ? previewPayload(init.body) : null,
          after: previewPayload(request.body),
        },
      });
    }
    const matchedDelayRules = delayRulesFor(url);
    const delay = Math.min(5000, matchedDelayRules.reduce((total, rule) => total + Math.max(0, Number(rule.action?.delayMs) || 0), 0));
    if (delay) {
      matchedDelayRules.forEach(rule => {
        const ms = Math.max(0, Number(rule.action?.delayMs) || 0);
        logIt(url, rule, null, {
          method,
          transport: 'fetch',
          outcome: 'delayed',
          summary: 'Delayed +' + ms + 'ms' + (delay < ms ? ' (capped at 5000ms)' : ''),
          details: { delayMs: ms, totalDelayMs: delay },
        });
      });
      await new Promise(resolve => setTimeout(resolve, delay));
    }

    let response = await originalFetch.call(this, request.input, request.init);
    const responseRules = unifiedRulesFor(url, 'modify-api-response');
    if (!responseRules.length || response.status === 0 || [204, 205, 304].includes(response.status)) return response;

    const origText = await response.clone().text();
    const { text, status, contentType } = applyResponseText(origText, responseRules);
    const headers = new Headers(response.headers);
    headers.delete('content-length');
    headers.delete('content-encoding');
    if (contentType) headers.set('content-type', contentType);
    const responseStatus = status || response.status;
    response = new Response([204, 205, 304].includes(responseStatus) ? null : text, {
      status: responseStatus,
      statusText: response.statusText,
      headers,
    });
    responseRules.forEach(rule => logIt(url, rule, responseStatus, {
      method,
      transport: 'fetch',
      outcome: 'modified',
      summary: 'Modified API response (' + responseStatus + ', ' + text.length + ' chars)',
      details: { before: previewPayload(origText), after: previewPayload(text) },
    }));
    return response;
  };

  const OriginalXHR = window.XMLHttpRequest;
  function RuleXHR() {
    const xhr = new OriginalXHR();
    const originalOpen = xhr.open.bind(xhr);
    const originalSend = xhr.send.bind(xhr);
    const originalAbort = xhr.abort.bind(xhr);
    let requestUrl = '';
    let method = 'GET';
    let async = true;
    let delayTimer = null;
    let mockTimer = null;
    let mockGeneration = 0;
    let mockPending = false;
    let adjusted = false;

    xhr.addEventListener('readystatechange', () => {
      if (xhr.readyState !== 4 || adjusted) return;
      const responseRules = unifiedRulesFor(requestUrl, 'modify-api-response');
      if (!responseRules.length || !['', 'text', 'json'].includes(xhr.responseType)) return;
      adjusted = true;
      try {
        const raw = xhr.responseType === 'json' ? JSON.stringify(xhr.response) : xhr.responseText;
        const { text, status, contentType } = applyResponseText(raw || '', responseRules);
        const finalStatus = status || xhr.status;
        const bodyless = [204, 205, 304].includes(finalStatus);
        const responseText = bodyless ? '' : text;
        const originalGetResponseHeader = xhr.getResponseHeader.bind(xhr);
        const originalGetAllResponseHeaders = xhr.getAllResponseHeaders.bind(xhr);
        Object.defineProperty(xhr, 'responseText', { configurable: true, get: () => responseText });
        Object.defineProperty(xhr, 'response', {
          configurable: true,
          get: () => bodyless ? null : xhr.responseType === 'json' ? JSON.parse(text) : text,
        });
        if (status) Object.defineProperty(xhr, 'status', { configurable: true, get: () => status });
        if (contentType) {
          Object.defineProperty(xhr, 'getResponseHeader', {
            configurable: true,
            value: name => String(name).toLowerCase() === 'content-type' ? contentType : originalGetResponseHeader(name),
          });
          Object.defineProperty(xhr, 'getAllResponseHeaders', {
            configurable: true,
            value: () => {
              const headers = originalGetAllResponseHeaders();
              return /^content-type:/im.test(headers)
                ? headers.replace(/^content-type:[^\r\n]*/im, 'content-type: ' + contentType)
                : headers + 'content-type: ' + contentType + '\r\n';
            },
          });
        }
        responseRules.forEach(rule => logIt(requestUrl, rule, finalStatus, {
          method,
          transport: 'xhr',
          outcome: 'modified',
          summary: 'Modified XHR response (' + finalStatus + ', ' + responseText.length + ' chars)',
          details: { before: previewPayload(raw), after: previewPayload(responseText) },
        }));
      } catch (error) {
        console.warn('[QAKit] Could not modify XHR response:', error.message);
      }
    }, { capture: true });

    xhr.open = function(nextMethod, url, ...args) {
      try { requestUrl = new URL(String(url), location.href).href; } catch { requestUrl = String(url); }
      method = String(nextMethod || 'GET');
      async = args[0] !== false;
      adjusted = false;
      clearTimeout(delayTimer);
      clearTimeout(mockTimer);
      mockPending = false;
      ['readyState', 'status', 'statusText', 'responseText', 'response', 'responseURL',
        'responseXML', 'getResponseHeader', 'getAllResponseHeaders'].forEach(name => { delete xhr[name]; });
      return originalOpen(nextMethod, url, ...args);
    };

    xhr.send = function(body) {
      const mock = findMock(requestUrl);
      const localResponse = findLocalResponse(requestUrl);
      const syntheticResponse = mock || localResponse;
      if (syntheticResponse) {
        if (localResponse && !mock) adjusted = true;
        if (xhr.readyState !== 1 || mockPending) throw new DOMException('Invalid state', 'InvalidStateError');
        mockPending = true;
        const generation = ++mockGeneration;
        const status = syntheticResponse.responseStatus || 200;
        const text = [204, 205, 304].includes(status) ? '' : asText(syntheticResponse.responseBody);
        const contentType = syntheticResponse.contentType || 'application/json';
        xhr.dispatchEvent(new ProgressEvent('loadstart'));
        const finishMock = () => {
          if (!mockPending || generation !== mockGeneration) return;
          let state = 2;
          const responseType = xhr.responseType;
          let response = text;
          if (responseType === 'json') {
            try { response = JSON.parse(text); } catch { response = null; }
          } else if (responseType === 'arraybuffer') {
            response = new TextEncoder().encode(text).buffer;
          } else if (responseType === 'blob') {
            response = new Blob([text], { type: contentType });
          } else if (responseType === 'document') {
            response = null;
          }
          Object.defineProperties(xhr, {
            readyState: { configurable: true, get: () => state },
            status: { configurable: true, get: () => status },
            statusText: { configurable: true, get: () => 'OK' },
            responseURL: { configurable: true, get: () => new URL(requestUrl, location.href).href },
            responseXML: { configurable: true, get: () => null },
            responseText: { configurable: true, get: () => {
              if (responseType && responseType !== 'text') throw new DOMException('Invalid response type', 'InvalidStateError');
              return state === 4 ? text : '';
            } },
            response: { configurable: true, get: () => state === 4 ? response : '' },
            getResponseHeader: { configurable: true, value: name =>
              String(name).toLowerCase() === 'content-type' ? contentType : null },
            getAllResponseHeaders: { configurable: true, value: () => 'content-type: ' + contentType + '\r\n' },
          });
          logIt(requestUrl, syntheticResponse, status, {
            method,
            transport: 'xhr',
            outcome: syntheticResponse.ruleType === 'modify-api-response' ? 'modified' : 'mocked',
            summary: (syntheticResponse.ruleType === 'modify-api-response' ? 'Served local XHR ' : 'Mocked XHR ') + status + (text ? ' (' + text.length + ' chars)' : ''),
            details: { after: previewPayload(text), contentType },
          });
          for (const nextState of [2, 3]) {
            state = nextState;
            xhr.dispatchEvent(new Event('readystatechange'));
            if (generation !== mockGeneration) return;
          }
          xhr.dispatchEvent(new ProgressEvent('progress'));
          state = 4;
          mockPending = false;
          xhr.dispatchEvent(new Event('readystatechange'));
          if (generation !== mockGeneration) return;
          xhr.dispatchEvent(new ProgressEvent('load'));
          if (generation === mockGeneration) xhr.dispatchEvent(new ProgressEvent('loadend'));
        };
        if (async) mockTimer = setTimeout(finishMock, 0);
        else finishMock();
        return;
      }

      const unified = window.__qUnifiedNetworkRules || [];
      const requestRule = modifiedRequest(requestUrl, null, method, unified);
      if (requestRule.matchedRule) {
        logIt(requestUrl, requestRule.matchedRule, null, {
          method,
          transport: 'xhr',
          outcome: 'modified',
          summary: 'Overrode XHR request body (' + (requestRule.body || '').length + ' chars)',
          details: {
            before: typeof body === 'string' ? previewPayload(body) : null,
            after: previewPayload(requestRule.body),
          },
        });
      }
      const outgoingBody = requestRule.init?.body ?? body;
      const matchedDelayRules = delayRulesFor(requestUrl);
      const delay = Math.min(5000, matchedDelayRules.reduce((total, rule) => total + Math.max(0, Number(rule.action?.delayMs) || 0), 0));

      if (delay) {
        matchedDelayRules.forEach(rule => {
          const ms = Math.max(0, Number(rule.action?.delayMs) || 0);
          logIt(requestUrl, rule, null, {
            method,
            transport: 'xhr',
            outcome: 'delayed',
            summary: 'Delayed XHR +' + ms + 'ms' + (delay < ms ? ' (capped at 5000ms)' : ''),
            details: { delayMs: ms, totalDelayMs: delay },
          });
        });
      }

      if (delay && async) {
        delayTimer = setTimeout(() => originalSend(outgoingBody), delay);
        return;
      }
      return originalSend(outgoingBody);
    };

    xhr.abort = function() {
      clearTimeout(delayTimer);
      const abortingMock = mockPending;
      if (mockPending) {
        mockGeneration++;
        mockPending = false;
        clearTimeout(mockTimer);
        ['readyState', 'status', 'statusText', 'responseText', 'response', 'responseURL',
          'responseXML', 'getResponseHeader', 'getAllResponseHeaders'].forEach(name => { delete xhr[name]; });
      }
      const result = originalAbort();
      if (abortingMock) {
        xhr.dispatchEvent(new ProgressEvent('abort'));
        xhr.dispatchEvent(new ProgressEvent('loadend'));
      }
      return result;
    };
    return xhr;
  }
  Object.setPrototypeOf(RuleXHR.prototype, OriginalXHR.prototype);
  Object.setPrototypeOf(RuleXHR, OriginalXHR);
  window.XMLHttpRequest = RuleXHR;
})();
