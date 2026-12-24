// Keeps what you type: on this computer at once, in Drive after a pause.
export function autosave({id, storage, write, onState, delay = 1200}) {
  const key = `draft:${id}`;
  let text;
  let sent;
  let timer;
  let chain = Promise.resolve();
  const flush = () => {
    clearTimeout(timer);
    chain = chain.then(async () => {
      const next = text;
      if (next === undefined || next === sent) return;
      onState('saving');
      try {
        await write(next);
        sent = next;
        if (text === next) await storage.remove(key);
        onState('saved');
      } catch (error) {
        onState('failed', error); // The draft stays, and is tried again.
      }
    });
    return chain;
  };
  return {
    flush,
    async change(value) {
      text = value;
      clearTimeout(timer);
      timer = setTimeout(flush, delay);
      await storage.set({[key]: value});
    },
  };
}
