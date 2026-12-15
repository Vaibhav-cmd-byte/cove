package com.vaibhav.cove;

import android.content.Context;
import android.speech.tts.TextToSpeech;
import android.webkit.JavascriptInterface;
import java.util.Locale;

/** The instructor's voice: the phone's own text-to-speech, spoken slowly. */
final class Voice {
    private TextToSpeech tts;
    private volatile boolean ready;
    private volatile String waiting;

    Voice(Context c) {
        tts = new TextToSpeech(c, status -> {
            if (status != TextToSpeech.SUCCESS || tts == null) return;
            int r = tts.setLanguage(new Locale("en", "IN"));
            if (r == TextToSpeech.LANG_MISSING_DATA || r == TextToSpeech.LANG_NOT_SUPPORTED) tts.setLanguage(Locale.ENGLISH);
            tts.setSpeechRate(.82f);
            tts.setPitch(.95f);
            ready = true;
            String w = waiting; waiting = null;
            if (w != null) say(w);
        });
    }
    @JavascriptInterface public void say(String s) {
        if (s == null || s.length() > 400) return;
        if (!ready) { waiting = s; return; }
        TextToSpeech t = tts; if (t != null) t.speak(s, TextToSpeech.QUEUE_FLUSH, null, "coach");
    }
    @JavascriptInterface public void stop() { waiting = null; TextToSpeech t = tts; if (ready && t != null) t.stop(); }
    void close() { TextToSpeech t = tts; tts = null; ready = false; if (t != null) t.shutdown(); }
}
