import React from 'react';
import { RealPillSyncApp } from './components/RealPillSyncApp';

export default function App() {
  return (
    <div className="min-h-screen w-full bg-[#F7F8F6] flex justify-center text-[#111817] font-sans antialiased">
      <main className="w-full sm:max-w-md h-[100dvh] bg-[#F7F8F6] sm:border-x sm:border-[#E4E8E5] flex flex-col relative overflow-hidden">
        <RealPillSyncApp />
      </main>
    </div>
  );
}
