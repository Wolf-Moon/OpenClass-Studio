import type { ObjectAction } from './actions';
import type { MediaEnd, MediaEndAction } from './mediaEnd';
/** Read-only adapter: opening the inspector never changes the project. */
export function legacyEvent(action?:ObjectAction):MediaEnd|undefined{
 if(!action||action.type==='none')return;
 const a:MediaEndAction=action.type==='page'||action.type==='pagePopup'
  ?{type:action.type,targetId:action.target,...('popup' in action?{popup:action.popup}:{})}
  :{...action} as MediaEndAction;
 return {version:1,trigger:'click',completion:'restart',actions:[a]};
}
