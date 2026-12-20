#import "NativeProfessionalAudioProvider.h"

#import <ReactCommon/CallInvoker.h>
#import <ReactCommon/TurboModule.h>
#import "NativeProfessionalAudio.h"

@implementation NativeProfessionalAudioProvider

- (std::shared_ptr<facebook::react::TurboModule>)getTurboModule:
    (const facebook::react::ObjCTurboModule::InitParams &)params {
  return std::make_shared<facebook::react::NativeProfessionalAudio>(params.jsInvoker);
}

@end
