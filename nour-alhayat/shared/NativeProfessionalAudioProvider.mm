#import "NativeProfessionalAudioProvider.h"

#import <ReactCommon/CallInvoker.h>
#import <ReactCommon/TurboModule.h>
#import <AVFoundation/AVFoundation.h>
#import "NativeProfessionalAudio.h"

@implementation NativeProfessionalAudioProvider

- (std::shared_ptr<facebook::react::TurboModule>)getTurboModule:
    (const facebook::react::ObjCTurboModule::InitParams &)params {
  AVAudioSession *audioSession = [AVAudioSession sharedInstance];
  NSError *audioSessionError = nil;
  [audioSession setCategory:AVAudioSessionCategoryPlayAndRecord
                         mode:AVAudioSessionModeDefault
                      options:(AVAudioSessionCategoryOptionMixWithOthers |
                               AVAudioSessionCategoryOptionAllowBluetooth |
                               AVAudioSessionCategoryOptionDefaultToSpeaker)
                        error:&audioSessionError];
  [audioSession setActive:YES error:&audioSessionError];
  return std::make_shared<facebook::react::NativeProfessionalAudio>(params.jsInvoker);
}

@end
