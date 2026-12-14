/*
 * gemini.js — Google Gemini support for Dawai Dost.
 *
 * Lets the app read medicine strips, prescriptions (photo or PDF) and answer
 * questions using a Gemini API key from Google AI Studio (aistudio.google.com).
 * The key is typed into the app's Settings and saved only on that phone.
 *
 * Used by index.html as:
 *   window.DawaiGemini.askGemini({key, model, prompt, parts, wantJson})
 * where `parts` are the app's own blocks:
 *   {type: 'image',    source: {media_type: 'image/jpeg',      data: <base64>}}
 *   {type: 'document', source: {media_type: 'application/pdf', data: <base64>}}
 */
(function () {
  'use strict';

  var ENDPOINT = 'https://generativelanguage.googleapis.com/v1beta/models/';
  // An alias that always points at Google's current Flash model.
  // You can type a specific model name in Settings instead.
  var DEFAULT_MODEL = 'gemini-flash-latest';

  // Turn the app's image/PDF blocks into Gemini "inline_data" parts.
  function toGeminiParts(parts) {
    var out = [];
    (parts || []).forEach(function (p) {
      if (!p || !p.source || !p.source.data) return;
      out.push({inline_data: {mime_type: p.source.media_type || 'image/jpeg', data: p.source.data}});
    });
    return out;
  }

  // Pull the first {...} JSON object out of the model's reply.
  function parseJson(text) {
    try { return JSON.parse(text); } catch (e) { /* fall through */ }
    var m = String(text).match(/\{[\s\S]*\}/);
    if (!m) { var err = new Error('The AI did not return the expected answer.'); err.status = 0; throw err; }
    return JSON.parse(m[0]);
  }

  async function askGemini(opts) {
    var key = (opts && opts.key) || '';
    var model = ((opts && opts.model) || DEFAULT_MODEL).replace(/^models\//, '');
    if (!key) { var e0 = new Error('No Gemini API key'); e0.status = 401; throw e0; }

    var body = {
      contents: [{role: 'user', parts: toGeminiParts(opts.parts).concat([{text: opts.prompt}])}]
    };
    if (opts.wantJson) body.generationConfig = {responseMimeType: 'application/json'};

    var res = await fetch(ENDPOINT + encodeURIComponent(model) + ':generateContent', {
      method: 'POST',
      headers: {'content-type': 'application/json', 'x-goog-api-key': key},
      body: JSON.stringify(body)
    });

    var data = null;
    try { data = await res.json(); } catch (e) { /* not JSON */ }

    if (!res.ok) {
      var msg = (data && data.error && data.error.message) || ('HTTP ' + res.status);
      var err = new Error(msg);
      // Gemini reports a wrong key as 400 with "API key not valid": treat it like 401.
      err.status = (res.status === 400 && /api key/i.test(msg)) ? 401 : res.status;
      throw err;
    }

    var cand = data && data.candidates && data.candidates[0];
    var text = ((cand && cand.content && cand.content.parts) || [])
      .map(function (p) { return p.text || ''; }).join('').trim();
    if (!text) {
      var blocked = (data && data.promptFeedback && data.promptFeedback.blockReason) || (cand && cand.finishReason) || 'empty';
      var e2 = new Error('The AI gave no answer (' + blocked + ').'); e2.status = 0; throw e2;
    }
    return opts.wantJson ? parseJson(text) : text;
  }

  window.DawaiGemini = {askGemini: askGemini, DEFAULT_MODEL: DEFAULT_MODEL};
})();
