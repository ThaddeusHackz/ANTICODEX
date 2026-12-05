export const initialBuffers = () => ({current:null,files:new Map()});
export function editorBuffers(state,e){
  const files=new Map(state.files), b=files.get(e.path);
  switch(e.type){
    case 'open': if(!b)files.set(e.path,{path:e.path,content:e.content,base:e.content,truncated:!!e.truncated});return {current:e.path,files};
    case 'select': return b?{...state,current:e.path}:state;
    case 'edit': if(!b || b.truncated)return state;files.set(e.path,{...b,content:e.content});break;
    case 'saved': if(!b)return state;files.set(e.path,{...b,base:e.content});break;
    case 'external': if(!b)return state;files.set(e.path,{...b,base:e.content,content:b.content===b.base?e.content:b.content});break;
    case 'close': files.delete(e.path);return {files,current:state.current===e.path?([...files.keys()].at(-1)??null):state.current};
    default:return state;
  }
  return {...state,files};
}
