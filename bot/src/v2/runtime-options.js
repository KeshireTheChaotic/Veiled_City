/** Gameplay defaults are on. Credentials, guild scope and persistence checks
 * are prerequisites, not feature flags. */
export function enabled(env,name,defaultValue=true){
 const value=env[name];
 if(value===undefined)return defaultValue;
 if(value!=='0'&&value!=='1')throw new Error(name+' must be 0 or 1');
 return value==='1';
}
export function nativeOptions(env){
 const native=enabled(env,'VK2_NATIVE'),inference=enabled(env,'VK2_INFERENCE'),publication=!enabled(env,'VK2_NO_SEND',false),rules=enabled(env,'VK2_RULES'),featureRolls=enabled(env,'VK2_FEATURE_ROLLS');
 return Object.freeze({native,inference,publication,rules,director:enabled(env,'VK2_DIRECTOR'),privateImports:enabled(env,'VK2_PRIVATE_IMPORTS'),featureRolls:featureRolls&&inference&&publication&&rules});
}
