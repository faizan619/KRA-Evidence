import "./globals.css";

export const metadata = {
  title: { default: "KRA Tracker", template: "%s · KRA Tracker" },
  description: "Log KRA evidence, track progress and export it to Excel.",
  applicationName: "KRA Tracker",
  appleWebApp: { capable: true, title: "KRA Tracker", statusBarStyle: "default" },
  formatDetection: { telephone: false },
};

export const viewport = {
  themeColor: "#1f3864",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({ children }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body className="min-h-dvh antialiased" suppressHydrationWarning>
        {children}
      </body>
    </html>
  );
}
