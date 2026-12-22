export const metadata = { title: "Offline" };

export default function OfflinePage() {
  return (
    <main className="grid min-h-dvh place-items-center p-6 text-center">
      <div>
        <h1 className="text-xl font-semibold">You are offline</h1>
        <p className="mt-2 text-sm text-muted">
          MentorOS does not store your personal data on this device, so it needs a connection. Reconnect and try again.
        </p>
      </div>
    </main>
  );
}
