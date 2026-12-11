package dev.salamiclient.friends;

import org.jetbrains.annotations.Nullable;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.WebSocket;
import java.nio.ByteBuffer;
import java.time.Duration;
import java.util.concurrent.CompletionStage;
import java.util.concurrent.LinkedBlockingQueue;
import java.util.concurrent.TimeUnit;

/**
 * WebSocket eines Anrufs ({@code v1/friends/call}). Senden läuft über eine eigene Warteschlange in
 * einem eigenen Thread, weil {@link WebSocket} immer nur eine Sendung gleichzeitig erlaubt; Ton fällt
 * weg, wenn die Leitung nicht nachkommt (lieber eine Lücke als wachsende Verzögerung). Alle Rückrufe
 * kommen aus Netz-Threads.
 */
public final class CallSocket implements WebSocket.Listener {
	/** Empfänger; jede Methode muss schnell sein und darf nie werfen. */
	public interface Handler {
		void onOpen();

		void onText(String text);

		void onBinary(ByteBuffer frame);

		/** Verbindung zu – genau einmal, auch wenn sie nie zustande kam. */
		void onClosed(int code, @Nullable Throwable failure);
	}

	private static final Duration CONNECT_TIMEOUT = Duration.ofSeconds(10);
	/** Etwa eine Sekunde Ton. */
	private static final int MAX_QUEUED = 50;

	private record Out(@Nullable String text, byte @Nullable [] binary) {}

	private static final Out STOP = new Out(null, null);

	private final Handler handler;
	private final LinkedBlockingQueue<Out> queue = new LinkedBlockingQueue<>();
	private final StringBuilder text = new StringBuilder();
	private boolean textOverflow;
	private @Nullable ByteBuffer binary;
	private boolean binaryOverflow;
	private volatile @Nullable WebSocket socket;
	private volatile boolean closed;
	private boolean reported;

	private CallSocket(Handler handler) {
		this.handler = handler;
	}

	/** Adresse des Anruf-WebSockets zur Basisadresse des Servers ({@code https → wss}, {@code http → ws}). */
	public static URI address(URI base) {
		URI http = base.resolve("v1/friends/call");
		String scheme = "http".equalsIgnoreCase(http.getScheme()) ? "ws" : "wss";
		return URI.create(scheme + "://" + http.getRawAuthority() + http.getRawPath());
	}

	/** Öffnet die Verbindung; das Ergebnis kommt über {@link Handler#onOpen} oder {@link Handler#onClosed}. */
	public static CallSocket open(HttpClient http, URI address, Handler handler) {
		CallSocket result = new CallSocket(handler);
		try {
			http.newWebSocketBuilder().connectTimeout(CONNECT_TIMEOUT).buildAsync(address, result).whenComplete((ws, failure) -> {
				if (failure != null) {
					result.finish(1006, FriendsApi.unwrap(failure));
				}
			});
		} catch (RuntimeException e) {
			result.finish(1006, e);
		}
		return result;
	}

	// ------------------------------------------------------------------ Senden

	public void send(String message) {
		if (!closed) {
			queue.offer(new Out(message, null));
		}
	}

	/** Ton-Frame; wird verworfen, wenn schon zu viel wartet. */
	public void send(byte[] frame) {
		if (!closed && queue.size() < MAX_QUEUED) {
			queue.offer(new Out(null, frame));
		}
	}

	/** Schließt die Verbindung (nach dem, was schon in der Warteschlange steht). */
	public void close() {
		if (closed) {
			return;
		}
		closed = true;
		// Noch im Aufbau? Dann beendet onOpen die Verbindung gleich wieder (STOP steht schon in der Schlange).
		queue.offer(STOP);
	}

	public boolean isClosed() {
		return closed;
	}

	private void pump(WebSocket ws) {
		try {
			while (true) {
				Out out = queue.take();
				if (out == STOP) {
					break;
				}
				if (out.text != null) {
					ws.sendText(out.text, true).get(10, TimeUnit.SECONDS);
				} else if (out.binary != null) {
					ws.sendBinary(ByteBuffer.wrap(out.binary), true).get(10, TimeUnit.SECONDS);
				}
			}
			ws.sendClose(WebSocket.NORMAL_CLOSURE, "").get(3, TimeUnit.SECONDS);
		} catch (InterruptedException e) {
			Thread.currentThread().interrupt();
		} catch (Exception e) {
			// Verbindung weg: unten abbrechen
		} finally {
			closed = true;
			queue.clear();
			// Der Server schließt nach dem Auflegen selbst; kommt nichts, hart beenden
			if (!ws.isInputClosed()) {
				try {
					Thread.sleep(500);
				} catch (InterruptedException e) {
					Thread.currentThread().interrupt();
				}
			}
			ws.abort();
			finish(WebSocket.NORMAL_CLOSURE, null);
		}
	}

	// ------------------------------------------------------------------ Empfangen (WebSocket.Listener)

	@Override
	public void onOpen(WebSocket webSocket) {
		socket = webSocket;
		Thread sender = new Thread(() -> pump(webSocket), "Salami Call Send");
		sender.setDaemon(true);
		sender.start();
		if (!closed) {
			try {
				handler.onOpen();
			} catch (RuntimeException ignored) {
				// Handler darf die Verbindung nicht kippen
			}
		}
		webSocket.request(1);
	}

	@Override
	public @Nullable CompletionStage<?> onText(WebSocket webSocket, CharSequence data, boolean last) {
		if (text.length() + data.length() > CallProtocol.MAX_INCOMING_TEXT) {
			textOverflow = true;
			text.setLength(0);
		} else if (!textOverflow) {
			text.append(data);
		}
		if (last) {
			if (!textOverflow && !closed) {
				String message = text.toString();
				try {
					handler.onText(message);
				} catch (RuntimeException ignored) {
					// kaputte Nachricht überspringen
				}
			}
			text.setLength(0);
			textOverflow = false;
		}
		webSocket.request(1);
		return null;
	}

	@Override
	public @Nullable CompletionStage<?> onBinary(WebSocket webSocket, ByteBuffer data, boolean last) {
		ByteBuffer frame = null;
		if (binary == null && last && !binaryOverflow) {
			frame = data; // Normalfall: ein Frame am Stück
		} else {
			if (binary == null) {
				binary = ByteBuffer.allocate(CallProtocol.MAX_FRAME_BYTES);
			}
			if (data.remaining() > binary.remaining()) {
				binaryOverflow = true;
			} else if (!binaryOverflow) {
				binary.put(data);
			}
			if (last) {
				if (!binaryOverflow) {
					binary.flip();
					frame = binary;
				}
				binary = null;
				binaryOverflow = false;
			}
		}
		if (frame != null && frame.remaining() <= CallProtocol.MAX_FRAME_BYTES && !closed) {
			try {
				handler.onBinary(frame);
			} catch (RuntimeException ignored) {
				// kaputten Frame überspringen
			}
		}
		webSocket.request(1);
		return null;
	}

	@Override
	public @Nullable CompletionStage<?> onClose(WebSocket webSocket, int statusCode, String reason) {
		closed = true;
		queue.offer(STOP);
		finish(statusCode, null);
		return null;
	}

	@Override
	public void onError(WebSocket webSocket, Throwable error) {
		closed = true;
		queue.offer(STOP);
		finish(1006, error);
	}

	private void finish(int code, @Nullable Throwable failure) {
		synchronized (this) {
			if (reported) {
				return;
			}
			reported = true;
		}
		closed = true;
		try {
			handler.onClosed(code, failure);
		} catch (RuntimeException ignored) {
			// nichts mehr zu retten
		}
	}
}
