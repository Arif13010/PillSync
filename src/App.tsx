import React from 'react';
import { RealPillSyncApp } from './components/RealPillSyncApp';

export default function App() {
  return (
    <div className="min-h-screen w-full bg-[#ECEAE2] flex justify-center text-[#142429] font-sans antialiased">
      <main className="w-full sm:max-w-md h-[100dvh] bg-[#F7F6F2] sm:border-x sm:border-[#DFDDD4] sm:shadow-[0_24px_60px_-15px_rgba(15,76,92,0.16)] flex flex-col relative overflow-hidden">
        <RealPillSyncApp />
      </main>
    </div>
  );
}
